using Microsoft.OpenApi;
using Swashbuckle.AspNetCore.SwaggerGen;

namespace TrailHub.BuildingBlocks.Web;

/// <summary>
/// Lists every property of an object schema as required. The API serializes every property (nulls included), so a
/// response never omits one; nullable properties stay nullable. Clients generated from the document then get
/// <c>name: T | null</c> instead of <c>name?: T</c>.
/// </summary>
internal sealed class AllPropertiesRequiredSchemaFilter : ISchemaFilter
{
    public void Apply(IOpenApiSchema schema, SchemaFilterContext context)
    {
        if (schema is not OpenApiSchema { Properties.Count: > 0 } objectSchema)
        {
            return;
        }

        objectSchema.Required ??= new HashSet<string>();
        foreach (var name in objectSchema.Properties.Keys)
        {
            objectSchema.Required.Add(name);
        }
    }
}
