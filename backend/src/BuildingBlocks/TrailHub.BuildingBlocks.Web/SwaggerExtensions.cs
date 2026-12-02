using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.OpenApi;

namespace TrailHub.BuildingBlocks.Web;

public static class SwaggerExtensions
{
    private const string BearerScheme = "Bearer";

    /// <summary>
    /// Swagger document for the service's controllers, with XML doc comments and an "Authorize"
    /// button that takes an Auth0 access token (or a development user id in Development auth mode).
    /// </summary>
    public static IServiceCollection AddTrailHubSwagger(this IServiceCollection services, string title)
    {
        services.AddEndpointsApiExplorer();
        services.AddSwaggerGen(options =>
        {
            options.SwaggerDoc("v1", new OpenApiInfo { Title = title, Version = "v1" });

            // Doc comments from every TrailHub assembly: requests and responses live in the Application projects.
            foreach (var xml in Directory.EnumerateFiles(AppContext.BaseDirectory, "TrailHub.*.xml").Order())
            {
                options.IncludeXmlComments(xml);
            }

            // Request and response types in different services can share a short name; full names avoid clashes.
            options.CustomSchemaIds(SchemaId);

            // The mobile app's API types are generated from these documents, so they must say exactly what the JSON
            // holds: every property is always sent, and only C# nullable ones can be null.
            options.SupportNonNullableReferenceTypes();
            // A bare $ref can't be marked nullable in OpenAPI 3.0; wrapping it in allOf can (e.g. `HiddenBy?`).
            options.UseAllOfToExtendReferenceSchemas();
            options.SchemaFilter<AllPropertiesRequiredSchemaFilter>();

            options.AddSecurityDefinition(BearerScheme, new OpenApiSecurityScheme
            {
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT",
                Description = "Auth0 access token (audience = the TrailHub API identifier).",
            });
            options.AddSecurityRequirement(document => new OpenApiSecurityRequirement
            {
                [new OpenApiSecuritySchemeReference(BearerScheme, document)] = [],
            });
        });
        return services;
    }

    /// <summary>
    /// The type's full name, with generic arguments spelled out readably:
    /// <c>TrailHub.BuildingBlocks.Application.PagedResult&lt;TrailHub.Trails.Application.Responses.ReviewResponse&gt;</c>.
    /// </summary>
    internal static string SchemaId(Type type)
    {
        if (!type.IsGenericType)
        {
            return type.FullName!.Replace('+', '.');
        }

        var definition = type.GetGenericTypeDefinition().FullName!;
        var name = definition[..definition.IndexOf('`')].Replace('+', '.');
        return $"{name}<{string.Join(",", type.GetGenericArguments().Select(SchemaId))}>";
    }

    /// <summary>Serves <c>/swagger/v1/swagger.json</c> and the UI at <c>/swagger</c> (Development, or when <c>Swagger:Enabled</c>).</summary>
    public static WebApplication UseTrailHubSwagger(this WebApplication app)
    {
        if (!app.Environment.IsDevelopment() && !app.Configuration.GetValue("Swagger:Enabled", false))
        {
            return app;
        }

        app.UseSwagger();
        app.UseSwaggerUI(options => options.SwaggerEndpoint("v1/swagger.json", "v1"));
        return app;
    }
}
