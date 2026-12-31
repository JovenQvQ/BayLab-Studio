// Shared by the add-in and the stand-alone .NET 8 exchange checks.
// All coordinates below are absolute project millimetres. Revit conversions
// happen only at the API boundary in Construction.cs.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace BayLab;

internal sealed class ModelFile
{
    public required string Schema { get; init; }
    public required string Units { get; init; }
    public required string Model { get; init; }
    public required Part[] Items { get; init; }
    public double[][] Grids { get; init; } = [];
    public IEnumerable<double> Elevations => Items.Select(p => p.Level).Distinct().Order();

    public static ModelFile Load(string path)
    {
        using var stream = File.OpenRead(path);
        if (stream.Length is 0 or > 8_388_608)
            throw new InvalidDataException("Choose a BayLab Revit file up to 8 MiB.");
        var data = JsonSerializer.Deserialize<ModelFile>(stream, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
            MaxDepth = 12
        }) ?? throw new InvalidDataException("Empty model.");
        if (data.Schema != "BayLab.Revit/1" || data.Units != "mm" ||
            data.Model is not { Length: > 0 and <= 150 } || data.Model.Any(char.IsControl) ||
            data.Items is not { Length: > 0 and <= 5000 } || data.Grids is not { Length: <= 100 })
            throw new InvalidDataException("Expected a BayLab.Revit/1 model in millimetres.");
        var tags = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var ids = new HashSet<string>();
        foreach (var part in data.Items)
        {
            if (part == null || !tags.Add(part.Tag) || !ids.Add(part.Guid))
                throw new InvalidDataException("Empty item or duplicate tag / IFC GlobalId.");
            part.Validate();
        }
        if (data.Elevations.Count() > 60 || data.Items.Sum(p => p.Boxes.Length) > 15000)
            throw new InvalidDataException("Too many levels or solid parts.");
        foreach (var g in data.Grids)
            if (!Part.Vector(g, 4) || (g[0] == g[2]) == (g[1] == g[3]) ||
                Math.Abs(g[0] - g[2]) + Math.Abs(g[1] - g[3]) < 10)
                throw new InvalidDataException("Expected a horizontal or vertical grid.");
        return data;
    }
}

internal sealed class MeshData
{
    public required double[][] V { get; init; }
    public required int[][] F { get; init; }

    public bool IsClosed()
    {
        if (V is not { Length: >= 4 and <= 256 } || F is not { Length: >= 4 and <= 256 } ||
            V.Any(v => !Part.Vector(v, 3))) return false;
        var edges = new HashSet<(int, int)>();
        double sixVolume = 0;
        foreach (int[] loop in F)
        {
            if (loop is not { Length: >= 3 and <= 128 } || loop.Any(i => i < 0 || i >= V.Length)
                || loop.Distinct().Count() != loop.Length) return false;
            for (int i = 0; i < loop.Length; i++)
                if (!edges.Add((loop[i], loop[(i + 1) % loop.Length]))) return false;
            var a = V[loop[0]];
            for (int i = 1; i < loop.Length - 1; i++)
            {
                var b = V[loop[i]];
                var c = V[loop[i + 1]];
                sixVolume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2])
                    + a[2] * (b[0] * c[1] - b[1] * c[0]);
            }
        }
        return sixVolume > 0 && edges.All(e => edges.Contains((e.Item2, e.Item1))) &&
            edges.Select(e => e.Item1).Distinct().Count() == V.Length;
    }
}

internal sealed class Part
{
    public required string Tag { get; init; }
    public required string Guid { get; init; }
    public required string Title { get; init; }
    public required string Type { get; init; }
    public required string Color { get; init; }
    public required double Level { get; init; }
    public string System { get; init; } = "";
    public double[][] Boxes { get; init; } = [];
    public double[][] Holes { get; init; } = [];
    public double Thickness { get; init; }
    public bool WidthAlongY { get; init; }
    public double[]? Cylinder { get; init; }
    public MeshData? Mesh { get; init; }
    public double[]? Axis { get; init; }

    internal static bool Vector(double[]? v, int n) =>
        v?.Length == n && v.All(x => double.IsFinite(x) && Math.Abs(x) <= 500000);

    public void Validate()
    {
        void Require(bool ok, string field)
        {
            if (!ok) throw new InvalidDataException($"Invalid {field} on {Tag}.");
        }
        Require(Regex.IsMatch(Tag ?? "", @"^[A-Za-z0-9_-]{1,48}\z") &&
            Regex.IsMatch(Guid ?? "", @"^[0-3][0-9A-Za-z_$]{21}\z") &&
            Regex.IsMatch(Color ?? "", @"^[a-fA-F0-9]{6}\z") &&
            Regex.IsMatch(Type ?? "", @"^Ifc[A-Za-z]{1,50}\z") &&
            Title is { Length: > 0 and <= 160 } && System is { Length: <= 100 } &&
            !Title.Any(char.IsControl) && !System.Any(char.IsControl) &&
            Math.Abs(Level) <= 500000, "identifier, colour or level");
        Require(Boxes is { Length: <= 150 } && Holes is { Length: <= 50 } &&
            (Boxes.Length > 0 ? 1 : 0) + (Mesh != null ? 1 : 0) + (Cylinder != null ? 1 : 0) == 1,
            "solid representation");
        foreach (var b in Boxes)
        {
            Require(Vector(b, 6) && b[3] - b[0] >= 1 && b[4] - b[1] >= 1 && b[5] - b[2] >= 1, "box");
            if (Type == "IfcWall")
                Require(Thickness >= 10 && (b[3] - b[0] == Thickness || b[4] - b[1] == Thickness), "wall thickness");
        }
        if (Cylinder is { } c)
            Require(Vector(c, 7) && c[6] >= 1 && Length(c) >= 1, "cylinder");
        if (Mesh != null) Require(Mesh.IsClosed(), "closed mesh");
        bool service = Type is "IfcDuctSegment" or "IfcPipeSegment" or "IfcCableCarrierSegment";
        Require(service == (Axis != null), "run type");
        if (Axis is { } a)
        {
            Require(Vector(a, 8) && a[6] >= 2 && a[7] >= 2 && Length(a) >= 3 &&
                Enumerable.Range(0, 3).Count(i => a[i] != a[i + 3]) == 1, "MEP axis");
            Require(!WidthAlongY || (Type == "IfcDuctSegment" && a[2] != a[5]), "profile orientation");
            if (Type == "IfcPipeSegment") Require(a[6] == a[7], "pipe diameter");
            if (Cylinder != null) Require(a.Take(6).SequenceEqual(Cylinder.Take(6)) &&
                a[6] == Cylinder[6] * 2, "pipe axis");
            if (Boxes.Length != 0) Require(Boxes.Length == 1 && Boxes[0].SequenceEqual(RunBounds()), "run envelope");
            if (Mesh != null)
            {
                var span = Bounds();
                var line = RunBounds();
                for (int i = 0; i < 3; i++)
                    if (a[i] == a[i + 3])
                        Require(Math.Abs(span[i] - line[i]) < 0.01 &&
                            Math.Abs(span[i + 3] - line[i + 3]) < 0.01, "run cross section");
                    else
                        Require(span[i] <= line[i] && span[i + 3] >= line[i + 3], "mitre length");
            }
        }
        if (Type is "IfcWall" or "IfcSlab") Require(Boxes.Length > 0, "panel shape");
        Require(Holes.Length == 0 || Type == "IfcSlab", "floor cutouts");
        if (Type == "IfcSlab")
        {
            var b = Bounds();
            double area = (b[3] - b[0]) * (b[4] - b[1]);
            foreach (var h in Holes)
            {
                Require(Vector(h, 4) && h[0] > b[0] && h[1] > b[1] && h[2] < b[3] && h[3] < b[4] &&
                    h[2] - h[0] >= 1 && h[3] - h[1] >= 1, "opening");
                area -= (h[2] - h[0]) * (h[3] - h[1]);
            }
            var rects = Holes.Concat(Boxes.Select(t => new[] { t[0], t[1], t[3], t[4] })).ToArray();
            for (int i = 0; i < rects.Length; i++)
                foreach (var other in rects.Take(i))
                    Require(other[2] <= rects[i][0] || other[3] <= rects[i][1] ||
                        other[0] >= rects[i][2] || other[1] >= rects[i][3], "overlapping floor pieces");
            Require(Boxes.All(t => t[2] == b[2] && t[5] == b[5]) &&
                Math.Abs(Boxes.Sum(t => (t[3] - t[0]) * (t[4] - t[1])) - area) < 0.01, "net floor area");
        }
    }

    // Keep the floor-plan centre fixed. Test both anchors without a Revit host.
    internal static double[] Resize(double[] bounds, double[] size, bool keepTop)
    {
        if (!Vector(bounds, 6) || !Vector(size, 3) || size.Any(n => n < 1))
            throw new InvalidDataException("Expected three positive box dimensions in mm.");
        var result = new double[6];
        for (int i = 0; i < 3; i++)
        {
            result[i] = i < 2
                ? (bounds[i] + bounds[i + 3] - size[i]) / 2
                : keepTop ? bounds[i + 3] - size[i] : bounds[i];
            result[i + 3] = result[i] + size[i];
        }
        if (!Vector(result, 6)) throw new InvalidDataException("The resized box is outside the model limits.");
        return result;
    }

    public static double Length(double[] a) => Math.Sqrt(
        Enumerable.Range(0, 3).Sum(i => Math.Pow(a[i + 3] - a[i], 2)));

    // A square-ended native run and a mitred reference solid have different
    // end faces. Never compare one of these against the other's bounding box.
    public double[] RunBounds()
    {
        var a = Axis!;
        var b = new double[6];
        int dim = WidthAlongY ? 7 : 6;
        for (int i = 0; i < 3; i++)
        {
            double radius = 0;
            if (a[i] == a[i + 3])
            {
                radius = a[dim] / 2;
                dim = 13 - dim; // Alternate width and height slots 6 and 7.
            }
            b[i] = Math.Min(a[i], a[i + 3]) - radius;
            b[i + 3] = Math.Max(a[i], a[i + 3]) + radius;
        }
        return b;
    }

    public double[] Bounds()
    {
        var b = new double[6];
        for (int i = 0; i < 3; i++)
        {
            if (Mesh != null)
            {
                b[i] = Mesh.V.Min(v => v[i]);
                b[i + 3] = Mesh.V.Max(v => v[i]);
            }
            else if (Cylinder is { } c)
            {
                double r = c[6] * Math.Sqrt(Math.Max(0, 1 - Math.Pow((c[i] - c[i + 3]) / Length(c), 2)));
                b[i] = Math.Min(c[i], c[i + 3]) - r;
                b[i + 3] = Math.Max(c[i], c[i + 3]) + r;
            }
            else
            {
                b[i] = Boxes.Min(t => t[i]);
                b[i + 3] = Boxes.Max(t => t[i + 3]);
            }
        }
        return b;
    }
}
