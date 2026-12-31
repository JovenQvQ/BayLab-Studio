using System;
using System.IO;
using System.Linq;
using Autodesk.Revit.Attributes;
using Autodesk.Revit.DB;
using Autodesk.Revit.UI;
using Forms = System.Windows.Forms;
using static BayLab.Geo;

namespace BayLab;

internal sealed class Window(IntPtr handle) : Forms.IWin32Window
{
    public IntPtr Handle => handle;
}

internal static class Input
{
    internal static ModelFile? Open(UIApplication app)
    {
        using var choose = new Forms.OpenFileDialog
        {
            Title = "Select a BayLab Revit model in millimetres",
            Filter = "BayLab model (*.revit.json)|*.revit.json",
            CheckFileExists = true,
            Multiselect = false,
            RestoreDirectory = true
        };
        if (choose.ShowDialog(new Window(app.MainWindowHandle)) != Forms.DialogResult.OK) return null;
        return ModelFile.Load(choose.FileName);
    }

    internal static Result Stop(string detail)
    {
        TaskDialog.Show("BayLab Studio", detail);
        return Result.Cancelled;
    }

    internal static string ShortMessage(Exception ex) =>
        ex.Message.Length <= 800 ? ex.Message : ex.Message[..800] + "…";
}

[Transaction(TransactionMode.Manual)]
public sealed class BuildModel : IExternalCommand
{
    public Result Execute(ExternalCommandData data, ref string message, ElementSet elements)
    {
        var app = data.Application;
        var ui = app.ActiveUIDocument;
        if (ui == null || ui.Document.IsFamilyDocument || ui.Document.IsReadOnly)
            return Input.Stop("Open a new, writable project from a metric template.");
        var doc = ui.Document;
        Construction? builder = null;
        try
        {
            if (Provenance.Elements(doc).Any())
                return Input.Stop("This file already contains BayLab elements. Use Check model or start another project to compare revisions.");
            var model = Input.Open(app);
            if (model == null) return Result.Cancelled;
            var choose = new TaskDialog("BayLab Studio")
            {
                MainInstruction = model.Model,
                MainContent = $"{model.Items.Length:N0} source objects, in mm. Use a new project. This command adds elements and views. It never saves the file.\n\n" +
                    "Columns, beams and equipment use DirectShape solids. MEP editing uses separate straight lengths without fittings. " +
                    "A missing service type leaves a tagged solid. Check pipe outside diameters in the template.",
                CommonButtons = TaskDialogCommonButtons.Cancel,
                DefaultButton = TaskDialogResult.Cancel
            };
            choose.AddCommandLink(TaskDialogCommandLinkId.CommandLink1,
                "Editable walls and floors", "Keep the exact service envelopes, including mitred joints.");
            choose.AddCommandLink(TaskDialogCommandLinkId.CommandLink2,
                "Editable walls, floors and MEP runs", "Use a systems or multi-discipline template. End faces and outside diameters can differ.");
            choose.AddCommandLink(TaskDialogCommandLinkId.CommandLink3,
                "Reference solids", "One DirectShape per source object. Good for comparison and deliberate clashes.");
            Mode? mode = choose.Show() switch
            {
                TaskDialogResult.CommandLink1 => Mode.Architecture,
                TaskDialogResult.CommandLink2 => Mode.Services,
                TaskDialogResult.CommandLink3 => Mode.Reference,
                _ => null
            };
            if (mode == null) return Result.Cancelled;
            builder = new Construction(doc, mode.Value);
            View3D view;
            using (var tx = new Transaction(doc, "BayLab - Build model"))
            {
                tx.Start();
                view = builder.Build(model);
                if (tx.Commit() != TransactionStatus.Committed)
                    throw new InvalidOperationException("Revit could not commit the model. Check the template and try Reference solids.");
            }
            string next = "Open BayLab 3D. Use Check model with the same JSON before saving a new RVT.";
            try { ui.RequestViewChange(view); }
            catch (Autodesk.Revit.Exceptions.InvalidOperationException) { /* Open manually. */ }
            var done = new TaskDialog("BayLab Studio")
            {
                MainInstruction = $"{model.Items.Length:N0} sources placed as {builder.Elements:N0} model elements",
                MainContent = $"{builder.WallPieces:N0} wall pieces, {builder.Floors} floors, {builder.NativeRuns} native runs.\n" +
                    $"{builder.Fallbacks.Count} requested runs used reference geometry.\n\n" + next,
                CommonButtons = TaskDialogCommonButtons.Ok
            };
            if (builder.Fallbacks.Count != 0)
                done.ExpandedContent = string.Join("\n", builder.Fallbacks.Take(12)) + "\nCheck model lists every fallback.";
            done.Show();
            return Result.Succeeded;
        }
        catch (Exception ex)
        {
            message = $"BayLab stopped at {builder?.Current ?? "file validation"}. No partial build is kept.\n" +
                Input.ShortMessage(ex);
            return Result.Failed;
        }
    }
}

[Transaction(TransactionMode.Manual)]
public sealed class ResizeBox : IExternalCommand
{
    public Result Execute(ExternalCommandData data, ref string message, ElementSet elements)
    {
        try
        {
            var ui = data.Application.ActiveUIDocument;
            if (ui == null || ui.Document.IsReadOnly) return Result.Cancelled;
            var ids = ui.Selection.GetElementIds();
            if (ids.Count != 1 || ui.Document.GetElement(ids.First()) is not DirectShape ds ||
                ds.ApplicationId != Geo.ApplicationId || Provenance.Get(ds) is not { Kind: "Box" } record)
                return Input.Stop("Select one rectangular BayLab solid, for example B-01. Edit native walls, floors or MEP in Properties.");
            if (ds.Pinned) return Input.Stop("This element is pinned. No changes were made.");
            var solids = Geo.Solids(ds.get_Geometry(new Options())).ToList();
            if (solids.Count != 1) return Input.Stop("Only a single rectangular solid can be resized.");
            var bounds = Geo.Bounds(solids);
            var dimensions = Enumerable.Range(0, 3).Select(i => bounds[i + 3] - bounds[i]).ToArray();
            double expected = dimensions.Select(Ft).Aggregate(1d, (a, b) => a * b);
            if (Math.Abs(expected - solids[0].Volume) > expected * 1e-6 || solids[0].Faces.Size != 6)
                return Input.Stop("Only boxes aligned with the project axes can be resized.");
            var material = solids[0].Faces.Cast<Face>().First().MaterialElementId;
            using var dialog = new Forms.Form
            {
                Text = "BayLab - " + record.Tag + " (mm)",
                Width = 410,
                Height = 302,
                FormBorderStyle = Forms.FormBorderStyle.FixedDialog,
                MaximizeBox = false,
                MinimizeBox = false,
                StartPosition = Forms.FormStartPosition.CenterParent,
                AutoScaleMode = Forms.AutoScaleMode.Dpi
            };
            Forms.NumericUpDown[] fields = new Forms.NumericUpDown[3];
            for (int i = 0; i < 3; i++)
            {
                dialog.Controls.Add(new Forms.Label { Left = 18, Top = 21 + 40 * i, Width = 130, Text = "XYZ"[i] + " dimension" });
                fields[i] = new Forms.NumericUpDown
                {
                    Left = 155,
                    Top = 18 + 40 * i,
                    Width = 205,
                    Minimum = 1,
                    Maximum = 500000,
                    DecimalPlaces = 2,
                    Value = (decimal)dimensions[i],
                    Increment = 10
                };
                dialog.Controls.Add(fields[i]);
            }
            var anchor = new Forms.CheckBox { Left = 19, Top = 145, Width = 350, Checked = true, Text = "Keep top elevation (uncheck to keep base)" };
            dialog.Controls.Add(anchor);
            dialog.Controls.Add(new Forms.Label { Left = 19, Top = 174, Width = 350, Text = "The centre in plan stays fixed. Recheck clearances." });
            var ok = new Forms.Button { Left = 167, Top = 208, Width = 92, Text = "Apply", DialogResult = Forms.DialogResult.OK };
            var cancel = new Forms.Button { Left = 269, Top = 208, Width = 92, Text = "Cancel", DialogResult = Forms.DialogResult.Cancel };
            dialog.Controls.Add(ok); dialog.Controls.Add(cancel);
            dialog.AcceptButton = ok; dialog.CancelButton = cancel;
            if (dialog.ShowDialog(new Window(data.Application.MainWindowHandle)) != Forms.DialogResult.OK)
                return Result.Cancelled;
            bounds = Part.Resize(bounds, fields.Select(f => (double)f.Value).ToArray(), anchor.Checked);
            using var tx = new Transaction(ui.Document, "BayLab - Resize " + record.Tag);
            tx.Start();
            ds.SetShape(new GeometryObject[] { Box(bounds, material) });
            return tx.Commit() == TransactionStatus.Committed ? Result.Succeeded : Result.Failed;
        }
        catch (Exception ex) { message = Input.ShortMessage(ex); return Result.Failed; }
    }
}
