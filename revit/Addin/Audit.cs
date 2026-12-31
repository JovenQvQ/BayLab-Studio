using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using Forms = System.Windows.Forms;
using static BayLab.Geo;

namespace BayLab;

[Transaction(TransactionMode.ReadOnly)]
public sealed class AuditModel : IExternalCommand
{
    private const double Tolerance = 1; // Millimetres. This is a transfer check, not a clash check.
    private static string Csv(string? value)
    {
        value ??= "";
        if (value.TrimStart() is ['=' or '+' or '-' or '@', ..]) value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }

    private static string CheckRun(MEPCurve run, Part part)
    {
        if (run.Location is not LocationCurve lc) return "Missing run axis";
        var axis = part.Axis!;
        XYZ a = Point(axis), b = Point(axis, 3);
        XYZ x = lc.Curve.GetEndPoint(0), y = lc.Curve.GetEndPoint(1);
        var error = Mm(Math.Min(Math.Max(a.DistanceTo(x), b.DistanceTo(y)), Math.Max(b.DistanceTo(x), a.DistanceTo(y))));
        if (error > Tolerance) return $"Axis change {error:0.##} mm";
        if (part.Type == "IfcPipeSegment")
        {
            var od = run.get_Parameter(BuiltInParameter.RBS_PIPE_OUTER_DIAMETER);
            if (od == null || !od.HasValue) return "Check pipe OD manually";
            double actual = Mm(od.AsDouble());
            if (Math.Abs(actual - axis[6]) > Tolerance)
                return $"Pipe OD {actual:0.##} mm, target {axis[6]:0.##} mm";
        }
        return "";
    }

    public Result Execute(ExternalCommandData data, ref string message, ElementSet elements)
    {
        try
        {
            var app = data.Application;
            var doc = app.ActiveUIDocument?.Document;
            if (doc == null) return Result.Cancelled;
            var placed = Provenance.Elements(doc).ToList();
            if (placed.Count == 0) return Input.Stop("Open a project built with BayLab first.");
            var source = Input.Open(app);
            if (source == null) return Result.Cancelled;
            var indexed = placed.Select(e => (Element: e, Origin: Provenance.Get(e)!)).ToLookup(t => t.Origin.Guid);
            var expected = source.Items.Select(p => p.Guid).ToHashSet();
            int flagged = 0;
            var csv = new StringBuilder("Source tag,IFC GlobalId,Part,Revit element id,Representation,Maximum bounds difference mm,Result\r\n");
            void Row(string tag, string guid, int number, Element? element, string kind, double? deviation, string note)
            {
                if (note != "") flagged++;
                csv.AppendLine(string.Join(",", Csv(tag), Csv(guid), number.ToString(),
                    element?.Id.Value.ToString(CultureInfo.InvariantCulture) ?? "", Csv(kind),
                    deviation?.ToString("0.###", CultureInfo.InvariantCulture) ?? "",
                    Csv(note == "" ? "Within 1 mm" : note)));
            }
            var options = new Options { DetailLevel = ViewDetailLevel.Fine };
            foreach (var p in source.Items)
            {
                var group = indexed[p.Guid].ToArray();
                if (group.Length == 0)
                {
                    Row(p.Tag, p.Guid, 0, null, "", null, "Missing source");
                    continue;
                }
                var split = group.Any(t => t.Origin.Kind == "Panel");
                var want = split ? Enumerable.Range(1, p.Boxes.Length).ToArray() : new[] { 0 };
                foreach (int i in want.Except(group.Select(t => t.Origin.Index)))
                    Row(p.Tag, p.Guid, i, null, "", null, "Missing part");
                foreach (var (element, r) in group)
                {
                    string result = "";
                    double? delta = null;
                    try
                    {
                        if (r.Tag != p.Tag || !want.Contains(r.Index)) result = "Unexpected source or piece";
                        else if (group.Count(t => t.Origin.Index == r.Index) > 1) result = "Duplicate";
                        else
                        {
                            var reference = split ? p.Boxes[r.Index - 1] :
                                r.Kind == "Run" ? p.RunBounds() : p.Bounds();
                            if (r.Kind == "Run" && element is MEPCurve run) result = CheckRun(run, p);
                            if (r.Kind == "Run fallback") result = "Requested MEP run placed as reference solid";
                            var measured = Bounds(Solids(element.get_Geometry(options)));
                            delta = measured.Zip(reference, (a, b) => Math.Abs(a - b)).Max();
                            if (delta > Tolerance)
                                result += (result.Length > 0 ? " / " : "") + "Bounds differ";
                            // Equal extents alone do not catch missing floor voids.
                            if (element is Floor floor)
                            {
                                var net = p.Boxes.Sum(b => Ft(b[3] - b[0]) * Ft(b[4] - b[1]) * Ft(b[5] - b[2]));
                                var vol = Solids(floor.get_Geometry(options)).Sum(s => s.Volume);
                                if (Math.Abs(net - vol) > Math.Max(1e-5, net * 1e-6))
                                    result += (result.Length > 0 ? " / " : "") + "Floor net volume differs";
                            }
                        }
                    }
                    catch (Exception e) { result = "Review manually. " + Input.ShortMessage(e); }
                    Row(p.Tag, p.Guid, r.Index, element, r.Kind, delta, result);
                }
            }
            foreach (var extra in indexed.Where(g => !expected.Contains(g.Key)).SelectMany(g => g))
                Row(extra.Origin.Tag, extra.Origin.Guid, extra.Origin.Index, extra.Element, extra.Origin.Kind, null, "Extra source");
            var prompt = new TaskDialog("BayLab transfer check")
            {
                MainInstruction = $"{flagged:N0} rows need review",
                MainContent = $"{source.Model}\n{source.Items.Length:N0} sources compared with {placed.Count:N0} tagged elements.\n" +
                    "Checks IDs, duplicates, solid bounds, floor net volume, native run ends and pipe outside diameter. " +
                    "Tolerance for lengths is 1 mm. This does not test clashes or connections.",
                CommonButtons = TaskDialogCommonButtons.Close
            };
            prompt.AddCommandLink(TaskDialogCommandLinkId.CommandLink1, "Save comparison CSV");
            if (prompt.Show() == TaskDialogResult.CommandLink1)
            {
                using var save = new Forms.SaveFileDialog
                {
                    Title = "Save comparison",
                    Filter = "CSV (*.csv)|*.csv",
                    FileName = "BayLab-Revit-check.csv",
                    RestoreDirectory = true,
                    OverwritePrompt = true
                };
                if (save.ShowDialog(new Window(app.MainWindowHandle)) == Forms.DialogResult.OK)
                    File.WriteAllText(save.FileName, csv.ToString(), new UTF8Encoding(true));
            }
            return Result.Succeeded;
        }
        catch (Exception ex) { message = Input.ShortMessage(ex); return Result.Failed; }
    }
}
