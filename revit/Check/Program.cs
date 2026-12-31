using BayLab;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Xml.Linq;

static void CheckBounds(ModelFile model, string name, string? output)
{
    var spans = model.Items.Select(p => new { p.Tag, p.Guid, box = p.Bounds() }).ToArray();
    if (spans.Any(p => Enumerable.Range(0, 3).Any(i => !(p.box[i + 3] > p.box[i]))))
        throw new Exception("Invalid bounding box in " + name);
    if (output == null) return;
    Directory.CreateDirectory(output);
    File.WriteAllText(Path.Combine(output, name + ".json"), JsonSerializer.Serialize(spans));
}

if (args.Length < 1) throw new ArgumentException("Pass a folder of .revit.json files.");
if (args[0] == "--inspect")
{
    if (args.Length is not (2 or 3)) throw new ArgumentException("Provide an input file or folder and optionally a separate bounds directory.");
    var files = Directory.Exists(args[1])
        ? Directory.GetFiles(args[1], "*.revit.json").Order().ToArray()
        : new[] { args[1] };
    if (files.Length == 0) throw new InvalidDataException("No .revit.json files found.");
    foreach (var file in files)
    {
        var m = ModelFile.Load(file);
        var stem = Path.GetFileNameWithoutExtension(Path.GetFileNameWithoutExtension(file));
        CheckBounds(m, stem, args.Length > 2 ? args[2] : null);
        if (args.Length == 2)
            Console.WriteLine($"{Path.GetFileName(file)}: {m.Items.Length} elements, {m.Elevations.Count()} levels, {m.Items.Count(p => p.Axis != null)} requested runs");
    }
    Console.WriteLine($"Validated {files.Length} inputs without starting Revit.");
    return;
}
var folder = args[0];
var expected = new Dictionary<string, int>
{
    ["Building"] = 3015,
    ["Level04-Combined"] = 368,
    ["Faculty-Civil"] = 2281,
    ["Faculty-Services"] = 734,
    ["Site-Logistics"] = 1044,
    ["Core-before"] = 19,
    ["Core-after"] = 19
};
foreach (var bay in new[] { "East", "West" })
    foreach (var name in new[] { "before", "least-cost", "shared" })
        expected[bay + "-" + name] = name == "before" ? 7 : 15;
foreach (var (name, count) in expected)
{
    var m = ModelFile.Load(Path.Combine(folder, name + ".revit.json"));
    if (m.Items.Length != count) throw new Exception("Unexpected element count in " + name);
    CheckBounds(m, name, args.Length > 1 ? args[1] : null);
    Console.WriteLine($"{name,-22} {count,5} parts   {m.Items.Count(p => p.Axis != null),3} MEP runs   {m.Elevations.Count(),2} levels");
}
var good = Path.Combine(folder, "West-shared.revit.json");
var beam = ModelFile.Load(good).Items.Single(p => p.Tag == "B-01").Bounds();
if (!beam.SequenceEqual(new double[] { 3600, 1200, 2780, 8400, 1800, 3600 }) ||
    !Part.Resize(beam, [4800, 600, 860], true).SequenceEqual(new double[] { 3600, 1200, 2740, 8400, 1800, 3600 }) ||
    !Part.Resize(beam, [5000, 500, 860], false).SequenceEqual(new double[] { 3500, 1250, 2780, 8500, 1750, 3640 }))
    throw new Exception("The beam exercise or the two resize anchors changed.");
var level = ModelFile.Load(Path.Combine(folder, "Level04-Combined.revit.json"));
var walls = level.Items.Where(p => p.Type == "IfcWall").ToList();
var slabs = level.Items.Where(p => p.Type == "IfcSlab").ToList();
var firstPanel = walls.Single(p => p.Tag == "04-WALL-03").Boxes[0];
if (level.Grids.Length != 18 || !level.Elevations.SequenceEqual(new double[] { 11280 }) ||
    level.Items.Count(p => p.Axis != null) != 66 || walls.Count != 56 || walls.Sum(w => w.Boxes.Length) != 259 ||
    level.Items.Length + walls.Sum(w => w.Boxes.Length - 1) != 571 || slabs.Count != 3 ||
    slabs.Single(p => p.Tag == "04-SL").Holes.Length != 9 ||
    !firstPanel.SequenceEqual(new double[] { 400, 0, 11280, 2100, 200, 14420 }))
    throw new Exception("Update the Level 04 exercise.");
Console.WriteLine("Beam edits, Level 04 wall exercise, grid and opening counts verified.");
var scratch = Path.GetTempFileName();
try
{
    void Reject(Action<JsonNode> change)
    {
        JsonNode n = JsonNode.Parse(File.ReadAllText(good))!;
        change(n);
        File.WriteAllText(scratch, n.ToJsonString());
        try { ModelFile.Load(scratch); }
        catch (Exception e) when (e is InvalidDataException or JsonException) { return; }
        throw new Exception("Malformed model was accepted.");
    }
    Reject(n => n["units"] = "ft");
    Reject(n => n["schema"] = "BayLab.Revit/2");
    Reject(n => n["items"]![0]!["tag"] = "B-02");
    Reject(n => n["items"]![0]!["guid"] = n["items"]![1]!["guid"]!.DeepClone());
    Reject(n => n["items"]![0]!["boxes"]![0]![3] = 0);
    Reject(n => n["items"]![5]!["mesh"]!["f"]![0]![0] = 999);
    Reject(n => n["items"]![5]!["axis"]![6] = 900);
    Reject(n => n["items"]![3]!["holes"] = JsonNode.Parse("[[5,5,140,140]]"));
    Console.WriteLine("Eight malformed examples rejected.");
}
finally { File.Delete(scratch); }

if (args.Length >= 4)
{
    using var binary = new PEReader(File.OpenRead(args[2]));
    var md = binary.GetMetadataReader();
    var commands = md.TypeDefinitions.Select(t => md.GetTypeDefinition(t))
        .Where(t => t.GetInterfaceImplementations().Any(i =>
        {
            var impl = md.GetInterfaceImplementation(i).Interface;
            return impl.Kind == HandleKind.TypeReference &&
                md.GetString(md.GetTypeReference((TypeReferenceHandle)impl).Name) == "IExternalCommand";
        })).Select(t => md.GetString(t.Namespace) + "." + md.GetString(t.Name)).ToHashSet();
    var entries = XDocument.Load(args[3]).Descendants("AddIn").ToList();
    if (entries.Count != 3 || entries.Select(e => Guid.Parse(e.Element("AddInId")!.Value)).Distinct().Count() != 3 ||
        !commands.SetEquals(entries.Select(e => e.Element("FullClassName")!.Value)) ||
        entries.Any(e => e.Element("Assembly")!.Value.Replace('\\', '/') != "BayLab2026/BayLab.Revit.dll"))
        throw new Exception("Assembly/manifest mismatch");
    var refs = md.AssemblyReferences.Select(r => md.GetAssemblyReference(r))
        .Where(r => md.GetString(r.Name) is "RevitAPI" or "RevitAPIUI").ToArray();
    if (refs.Length != 2 || refs.Any(r => r.Version.Major != 26)) throw new Exception("Check Revit API references");
    Console.WriteLine($"Manifest and Revit {refs[0].Version} metadata OK: {string.Join(", ", commands)}");
}
