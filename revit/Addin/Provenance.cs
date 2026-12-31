using System;
using System.Collections.Generic;
using System.Linq;
using Autodesk.Revit.DB;
using Autodesk.Revit.DB.ExtensibleStorage;

namespace BayLab;

// Extensible Storage survives Save As, language changes and edits to Mark and
// Comments. The source IFC id is a comparison key, not a native Revit UniqueId.
internal record Provenance(string Tag, string Guid, int Index, string Kind)
{
    private static readonly Guid SchemaId = new("BA17ACB0-4786-4EA7-88DC-EE5DF265145B");

    private static Schema CreateSchema()
    {
        using var b = new SchemaBuilder(SchemaId);
        b.SetSchemaName("BayLabSourceV1");
        b.SetReadAccessLevel(AccessLevel.Public);
        b.SetWriteAccessLevel(AccessLevel.Public);
        b.AddSimpleField("SourceTag", typeof(string));
        b.AddSimpleField("SourceId", typeof(string));
        b.AddSimpleField("SourceIndex", typeof(int));
        b.AddSimpleField("Representation", typeof(string));
        return b.Finish();
    }

    internal static void Record(Element e, Part p, int part, string kind)
    {
        var s = Schema.Lookup(SchemaId) ?? CreateSchema();
        using var data = new Entity(s);
        data.Set("SourceTag", p.Tag);
        data.Set("SourceId", p.Guid);
        data.Set("SourceIndex", part);
        data.Set("Representation", kind);
        e.SetEntity(data);
    }

    internal static Provenance? Get(Element e)
    {
        var s = Schema.Lookup(SchemaId);
        if (s == null) return null;
        using var data = e.GetEntity(s);
        if (!data.IsValid()) return null;
        return new Provenance(data.Get<string>("SourceTag"), data.Get<string>("SourceId"),
            data.Get<int>("SourceIndex"), data.Get<string>("Representation"));
    }

    internal static IEnumerable<Element> Elements(Document doc)
    {
        if (Schema.Lookup(SchemaId) == null) return Array.Empty<Element>();
        return new FilteredElementCollector(doc)
            .WherePasses(new ExtensibleStorageFilter(SchemaId)).WhereElementIsNotElementType().ToElements();
    }
}
