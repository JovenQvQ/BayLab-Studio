using System;
using System.Collections.Generic;
using System.Linq;
using Autodesk.Revit.DB;

namespace BayLab;

internal static class Geo
{
    internal const string ApplicationId = "BayLab.Studio.2026";
    internal static double Ft(double mm) => UnitUtils.ConvertToInternalUnits(mm, UnitTypeId.Millimeters);
    internal static double Mm(double ft) => UnitUtils.ConvertFromInternalUnits(ft, UnitTypeId.Millimeters);
    internal static XYZ Point(double x, double y, double z) => new(Ft(x), Ft(y), Ft(z));
    internal static XYZ Point(double[] q, int start = 0) => Point(q[start], q[start + 1], q[start + 2]);

    internal static CurveLoop Rect(double x, double y, double x2, double y2, double z)
    {
        var v = new[] { Point(x, y, z), Point(x2, y, z), Point(x2, y2, z), Point(x, y2, z) };
        var path = new CurveLoop();
        for (int i = 0; i < 4; i++) path.Append(Line.CreateBound(v[i], v[(i + 1) % 4]));
        return path;
    }

    internal static Solid Box(double[] b, ElementId material)
    {
        var outline = Rect(b[0], b[1], b[3], b[4], b[2]);
        return GeometryCreationUtilities.CreateExtrusionGeometry(
            new[] { outline }, XYZ.BasisZ, Ft(b[5] - b[2]), new SolidOptions(material, ElementId.InvalidElementId));
    }

    private static Solid Cylinder(double[] c, ElementId material)
    {
        var a = Point(c);
        var axis = Point(c, 3) - a;
        var w = axis.Normalize();
        var u = w.CrossProduct(Math.Abs(w.Z) < 0.9 ? XYZ.BasisZ : XYZ.BasisX).Normalize();
        var v = w.CrossProduct(u);
        var profile = new CurveLoop();
        profile.Append(Arc.Create(a, Ft(c[6]), 0, Math.PI, u, v));
        profile.Append(Arc.Create(a, Ft(c[6]), Math.PI, 2 * Math.PI, u, v));
        return GeometryCreationUtilities.CreateExtrusionGeometry(
            new[] { profile }, w, axis.GetLength(), new SolidOptions(material, ElementId.InvalidElementId));
    }

    private static Solid Mitre(MeshData mesh, ElementId material)
    {
        using var builder = new TessellatedShapeBuilder();
        builder.OpenConnectedFaceSet(true);
        foreach (var loop in mesh.F)
        {
            var face = new TessellatedFace(loop.Select(i => Point(mesh.V[i])).ToList(), material);
            if (!builder.DoesFaceHaveEnoughLoopsAndVertices(face))
                throw new InvalidOperationException("Revit rejected a mitred face.");
            builder.AddFace(face);
        }
        builder.CloseConnectedFaceSet();
        builder.Target = TessellatedShapeBuilderTarget.Solid;
        builder.Fallback = TessellatedShapeBuilderFallback.Abort;
        builder.Build();
        var result = builder.GetBuildResult().GetGeometricalObjects();
        if (result.Count != 1 || result[0] is not Solid body || body.Volume <= 0)
            throw new InvalidOperationException("Expected one closed mitred solid.");
        return body;
    }

    internal static DirectShape Shape(Document doc, Part p, ElementId material)
    {
        var category = p.Type switch
        {
            "IfcBeam" => BuiltInCategory.OST_StructuralFraming,
            "IfcColumn" => BuiltInCategory.OST_StructuralColumns,
            "IfcFooting" => BuiltInCategory.OST_StructuralFoundation,
            "IfcWall" => BuiltInCategory.OST_Walls,
            "IfcSlab" => BuiltInCategory.OST_Floors,
            "IfcDoor" => BuiltInCategory.OST_Doors,
            "IfcWindow" => BuiltInCategory.OST_Windows,
            "IfcStairFlight" => BuiltInCategory.OST_Stairs,
            "IfcPipeSegment" => BuiltInCategory.OST_PipeCurves,
            "IfcDuctSegment" => BuiltInCategory.OST_DuctCurves,
            "IfcCableCarrierSegment" => BuiltInCategory.OST_CableTray,
            "IfcUnitaryEquipment" => BuiltInCategory.OST_MechanicalEquipment,
            "IfcElectricDistributionBoard" => BuiltInCategory.OST_ElectricalEquipment,
            _ => BuiltInCategory.OST_GenericModel
        };
        var id = new ElementId(category);
        if (!DirectShape.IsValidCategoryId(id, doc))
            id = new ElementId(BuiltInCategory.OST_GenericModel);
        var obj = DirectShape.CreateElement(doc, id);
        obj.ApplicationId = ApplicationId;
        obj.ApplicationDataId = p.Guid;
        obj.Name = p.Tag + " - " + p.Title;
        var solids = new List<GeometryObject>();
        if (p.Mesh != null) solids.Add(Mitre(p.Mesh, material));
        else if (p.Cylinder != null) solids.Add(Cylinder(p.Cylinder, material));
        else foreach (var b in p.Boxes) solids.Add(Box(b, material));
        obj.SetShape(solids);
        return obj;
    }

    // Read the actual solids, without plan symbols, control handles or centreline
    // extensions. This also works after a Revit user has moved a component.
    internal static IEnumerable<Solid> Solids(GeometryElement geo)
    {
        foreach (GeometryObject g in geo)
        {
            if (g is Solid s && s.Faces.Size > 0 && s.Volume > 0) yield return s;
            else if (g is GeometryInstance inst)
                foreach (var sub in Solids(inst.GetInstanceGeometry())) yield return sub;
        }
    }

    internal static double[] Bounds(IEnumerable<Solid> solids)
    {
        var b = new[] { double.PositiveInfinity, double.PositiveInfinity, double.PositiveInfinity,
            double.NegativeInfinity, double.NegativeInfinity, double.NegativeInfinity };
        foreach (var s in solids)
        {
            var box = s.GetBoundingBox();
            for (int k = 0; k < 8; k++)
            {
                XYZ p = box.Transform.OfPoint(new XYZ(
                    (k & 1) == 0 ? box.Min.X : box.Max.X, (k & 2) == 0 ? box.Min.Y : box.Max.Y,
                    (k & 4) == 0 ? box.Min.Z : box.Max.Z));
                for (int i = 0; i < 3; i++)
                {
                    b[i] = Math.Min(b[i], Mm(p[i]));
                    b[i + 3] = Math.Max(b[i + 3], Mm(p[i]));
                }
            }
        }
        if (!double.IsFinite(b[0])) throw new InvalidOperationException("No model solids found.");
        return b;
    }
}
