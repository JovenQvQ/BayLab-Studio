using System;
using System.Collections.Generic;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.Electrical;
using Autodesk.Revit.DB.Mechanical;
using Autodesk.Revit.DB.Plumbing;
using static BayLab.Geo;

namespace BayLab;

internal enum Mode { Reference, Architecture, Services }

internal sealed class Construction(Document doc, Mode mode)
{
    private readonly Dictionary<double, Level> levels = [];
    private readonly Dictionary<string, ElementId> materials = [];
    private readonly Dictionary<string, HostObjAttributes> types = [];
    private readonly List<ElementId> vertical = [];
    private readonly Dictionary<ElementId, Part> runs = [];
    internal int Elements, WallPieces, Floors;
    internal int NativeRuns => runs.Count;
    internal readonly List<string> Fallbacks = [];
    internal string Current = "project setup";

    private IEnumerable<T> All<T>() where T : Element =>
        new FilteredElementCollector(doc).OfClass(typeof(T)).Cast<T>().OrderBy(e => e.Id.Value);

    private ElementId MaterialId(Part p)
    {
        if (materials.TryGetValue(p.Color, out var id)) return id;
        var name = "BayLab " + p.Color;
        var existing = All<Material>().FirstOrDefault(m => m.Name == name);
        if (existing != null) return materials[p.Color] = existing.Id;
        id = Material.Create(doc, name);
        var mat = (Material)doc.GetElement(id);
        var c = Convert.FromHexString(p.Color);
        mat.Color = new Color(c[0], c[1], c[2]);
        return materials[p.Color] = id;
    }

    private ElementId LayerType(Part p, double thickness, bool wall)
    {
        var name = FormattableString.Invariant($"BL {(wall ? "wall" : "slab")} {thickness:0.###} mm {p.Color}");
        if (types.TryGetValue(name, out var cached)) return cached.Id;
        HostObjAttributes? original = wall
            ? All<WallType>().FirstOrDefault(t => t.Kind == WallKind.Basic && t.GetCompoundStructure() is { IsVerticallyCompound: false })
            : All<FloorType>().FirstOrDefault(t => !t.IsFoundationSlab);
        if (original == null)
            throw new InvalidOperationException("The template needs normal wall and floor types. Try Reference mode.");
        var copy = (HostObjAttributes)original.Duplicate(name);
        var cs = CompoundStructure.CreateSingleLayerCompoundStructure(
            MaterialFunctionAssignment.Structure, Ft(thickness), MaterialId(p));
        copy.SetCompoundStructure(cs);
        types.Add(name, copy);
        return copy.Id;
    }

    private Wall Panel(Part p, double[] b)
    {
        bool alongX = b[4] - b[1] == p.Thickness;
        var x = (b[0] + b[3]) / 2;
        var y = (b[1] + b[4]) / 2;
        var a = alongX ? Point(b[0], y, p.Level) : Point(x, b[1], p.Level);
        var end = alongX ? Point(b[3], y, p.Level) : Point(x, b[4], p.Level);
        var l = levels[p.Level];
        var wall = Wall.Create(doc, Line.CreateBound(a, end), LayerType(p, p.Thickness, true),
            l.Id, Ft(b[5] - b[2]), Ft(b[2]) - l.ProjectElevation, false, false);
        // Preserve the exact column, doorway and shaft openings in the source.
        WallUtils.DisallowWallJoinAtEnd(wall, 0);
        WallUtils.DisallowWallJoinAtEnd(wall, 1);
        return wall;
    }

    private Floor Slab(Part p)
    {
        var b = p.Bounds();
        var profile = new List<CurveLoop> { Rect(b[0], b[1], b[3], b[4], p.Level) };
        foreach (var h in p.Holes)
        {
            var hole = Rect(h[0], h[1], h[2], h[3], p.Level);
            hole.Flip();
            profile.Add(hole);
        }
        var l = levels[p.Level];
        var slab = Floor.Create(doc, profile, LayerType(p, b[5] - b[2], false), l.Id);
        SetLength(slab, BuiltInParameter.FLOOR_HEIGHTABOVELEVEL_PARAM, b[5] - Mm(l.ProjectElevation));
        return slab;
    }

    private static void SetLength(Element element, BuiltInParameter parameter, double mm)
    {
        var value = element.get_Parameter(parameter);
        if (value == null || value.StorageType != StorageType.Double)
            throw new InvalidOperationException("Required size parameter is absent: " + parameter);
        if (Math.Abs(Mm(value.AsDouble()) - mm) < 0.001) return;
        if (value.IsReadOnly || !value.Set(Ft(mm)) || Math.Abs(Mm(value.AsDouble()) - mm) > 0.001)
            throw new InvalidOperationException("Template does not allow the requested " + parameter);
    }

    private DuctType? duct;
    private PipeType? pipe;
    private CableTrayType? tray;
    private Dictionary<MEPSystemClassification, ElementId>? systems;

    private void PrepareRuns()
    {
        duct = All<DuctType>().FirstOrDefault(t => t.Shape == ConnectorProfileType.Rectangular);
        pipe = All<PipeType>().FirstOrDefault();
        tray = All<CableTrayType>().FirstOrDefault();
        systems = All<MechanicalSystemType>().Cast<MEPSystemType>().Concat(All<PipingSystemType>())
            .GroupBy(t => t.SystemClassification).ToDictionary(g => g.Key, g => g.First().Id);
    }

    private MEPCurve? MakeRun(Part p)
    {
        var t = p.Axis!;
        var a = Point(t);
        var b = Point(t, 3);
        var level = levels[p.Level].Id;
        if (p.Type == "IfcCableCarrierSegment")
        {
            if (tray == null) return null;
            var line = CableTray.Create(doc, tray.Id, a, b, level);
            SetLength(line, BuiltInParameter.RBS_CABLETRAY_WIDTH_PARAM, t[6]);
            SetLength(line, BuiltInParameter.RBS_CABLETRAY_HEIGHT_PARAM, t[7]);
            return line;
        }
        var classification = p.System switch
        {
            "Smoke extract" => MEPSystemClassification.ExhaustAir,
            "Smoke prevention" => MEPSystemClassification.SupplyAir,
            "Cold water" => MEPSystemClassification.DomesticColdWater,
            "Hydrant main" or "Sprinkler" => MEPSystemClassification.FireProtectWet,
            "Rainwater" => MEPSystemClassification.Storm,
            "Sanitary drainage" => MEPSystemClassification.Sanitary,
            _ => MEPSystemClassification.UndefinedSystemClassification
        };
        if (classification == MEPSystemClassification.UndefinedSystemClassification ||
            !systems!.TryGetValue(classification, out var sys)) return null;
        if (p.Type == "IfcDuctSegment" && duct != null)
        {
            var line = Duct.Create(doc, sys, duct.Id, level, a, b);
            SetLength(line, BuiltInParameter.RBS_CURVE_WIDTH_PARAM, t[6]);
            SetLength(line, BuiltInParameter.RBS_CURVE_HEIGHT_PARAM, t[7]);
            return line;
        }
        if (p.Type == "IfcPipeSegment" && pipe != null)
        {
            // Revit resolves nominal to OD using the template segment table.
            // The audit reports OD differences separately from axis alignment.
            var line = Pipe.Create(doc, sys, pipe.Id, level, a, b);
            SetLength(line, BuiltInParameter.RBS_PIPE_DIAMETER_PARAM, t[6]);
            return line;
        }
        return null;
    }

    private MEPCurve? TryRun(Part p)
    {
        using var attempt = new SubTransaction(doc);
        attempt.Start();
        try
        {
            var run = MakeRun(p);
            if (run != null)
            {
                if (attempt.Commit() != TransactionStatus.Committed)
                    throw new InvalidOperationException("Run placement failed.");
                return run;
            }
            Fallbacks.Add(p.Tag + ": no matching type or system");
        }
        catch (Exception e) when (e is Autodesk.Revit.Exceptions.ArgumentException
                                    or Autodesk.Revit.Exceptions.InvalidOperationException
                                    or InvalidOperationException)
        {
            // Do not suppress failed regenerations or document-level failures.
            if (attempt.GetStatus() != TransactionStatus.Started) throw;
            Fallbacks.Add(p.Tag + ": " + e.Message);
        }
        if (attempt.RollBack() != TransactionStatus.RolledBack)
            throw new InvalidOperationException("Could not undo the rejected segment.");
        return null;
    }

    private void Track(Element e, Part p, int part, string kind)
    {
        var mark = p.Tag + (part == 0 ? "" : "." + part);
        var summary = $"BayLab | {mark} | {p.Guid} | {kind} | {p.Title} | {p.System}";
        var note = e.get_Parameter(BuiltInParameter.ALL_MODEL_INSTANCE_COMMENTS);
        if (note is { IsReadOnly: false }) note.Set(summary);
        var key = e.get_Parameter(BuiltInParameter.ALL_MODEL_MARK);
        if (key is { IsReadOnly: false }) key.Set("BL-" + mark);
        Provenance.Record(e, p, part, kind);
        Elements++;
    }

    private void Place(Part p)
    {
        Current = p.Tag;
        if (mode != Mode.Reference && p.Type == "IfcWall")
        {
            for (int i = 0; i < p.Boxes.Length; i++)
            {
                Track(Panel(p, p.Boxes[i]), p, i + 1, "Panel");
                WallPieces++;
            }
            return;
        }
        if (mode != Mode.Reference && p.Type == "IfcSlab")
        {
            Track(Slab(p), p, 0, "Floor");
            Floors++;
            return;
        }
        if (mode == Mode.Services && p.Axis != null && TryRun(p) is { } run)
        {
            runs[run.Id] = p;
            Track(run, p, 0, "Run");
            if (p.Axis[2] != p.Axis[5] && p.Axis[6] != p.Axis[7]) vertical.Add(run.Id);
            return;
        }
        var piece = Shape(doc, p, MaterialId(p));
        Track(piece, p, 0, mode == Mode.Services && p.Axis != null
            ? "Run fallback" : p.Boxes.Length == 1 ? "Box" : "Solid");
    }

    private void OrientVerticals()
    {
        foreach (var id in vertical)
        {
            var p = runs[id];
            Current = p.Tag;
            var curve = (MEPCurve)doc.GetElement(id);
            var end = curve.ConnectorManager.Connectors.Cast<Connector>()
                .First(c => c.ConnectorType == ConnectorType.End);
            var x = end.CoordinateSystem.BasisX;
            var desired = p.WidthAlongY ? XYZ.BasisY : XYZ.BasisX;
            if (Math.Abs(x.DotProduct(desired)) < 0.5)
            {
                var a = p.Axis!;
                var axis = Line.CreateUnbound(Point(a), XYZ.BasisZ);
                ElementTransformUtils.RotateElement(doc, id, axis, Math.PI / 2);
            }
        }
    }

    internal View3D Build(ModelFile data)
    {
        var existing = All<Level>().ToList();
        foreach (double z in data.Elevations)
        {
            var l = existing.FirstOrDefault(e => Math.Abs(Mm(e.ProjectElevation) - z) < 0.001);
            if (l == null)
            {
                l = Level.Create(doc, Ft(z));
                l.Name = FormattableString.Invariant($"BL {z:0.###} mm");
            }
            levels.Add(z, l);
        }
        int ix = 0, iy = 0;
        foreach (var g in data.Grids)
        {
            var grid = Grid.Create(doc, Line.CreateBound(Point(g[0], g[1], 0), Point(g[2], g[3], 0)));
            grid.Name = g[0] == g[2] ? "BL-" + (++ix) : "BL-" + (char)('A' + iy++);
        }
        if (mode == Mode.Services) PrepareRuns();
        foreach (var p in data.Items) Place(p);
        doc.Regenerate();
        OrientVerticals();
        Current = "view creation";
        var views = All<ViewFamilyType>().ToList();
        var type = views.First(v => v.ViewFamily == ViewFamily.ThreeDimensional);
        var view = View3D.CreateIsometric(doc, type.Id);
        view.Name = "BayLab 3D";
        view.ViewTemplateId = ElementId.InvalidElementId;
        view.Discipline = ViewDiscipline.Coordination;
        view.DisplayStyle = DisplayStyle.ShadingWithEdges;
        view.DetailLevel = ViewDetailLevel.Fine;
        var planType = views.FirstOrDefault(v => v.ViewFamily == ViewFamily.FloorPlan);
        if (planType != null)
        {
            var target = levels.TryGetValue(11280, out var level04) ? level04 : levels.Values.First();
            var plan = ViewPlan.Create(doc, planType.Id, target.Id);
            plan.Name = "BayLab plan - " + target.Name;
            plan.ViewTemplateId = ElementId.InvalidElementId;
            plan.Discipline = ViewDiscipline.Coordination;
        }
        return view;
    }
}
