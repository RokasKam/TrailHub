using System.Data;
using MassTransit;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using TrailHub.BuildingBlocks.Application;

namespace TrailHub.BuildingBlocks.Infrastructure.Messaging;

public static class MessagingExtensions
{
    /// <summary>
    /// Messaging for a service that publishes events: they go through an outbox in <typeparamref name="TContext"/>'s
    /// database (map its tables with <see cref="OutboxModelExtensions.AddTrailHubOutbox"/>). Consumers use it too: what a consumer
    /// saves and publishes is committed together, and a message delivered twice is handled once.
    /// </summary>
    public static IServiceCollection AddTrailHubMessaging<TContext>(
        this IServiceCollection services,
        IConfiguration configuration,
        Action<IBusRegistrationConfigurator>? configureConsumers = null)
        where TContext : DbContext =>
        services.AddTrailHubMessaging(configuration, bus =>
        {
            configureConsumers?.Invoke(bus);
            bus.AddEntityFrameworkOutbox<TContext>(outbox =>
            {
                outbox.UsePostgres();
                outbox.UseBusOutbox();
                // Row versions guard concurrent edits; the default (repeatable read) would only add serialization failures.
                outbox.IsolationLevel = IsolationLevel.ReadCommitted;
                // Events normally go out right after the save; this picks up what a crash or a broker outage left behind.
                outbox.QueryDelay = TimeSpan.FromSeconds(5);
            });
            bus.AddConfigureEndpointsCallback((context, _, endpoint) => endpoint.UseEntityFrameworkOutbox<TContext>(context));
        });

    /// <summary>
    /// Configures MassTransit over RabbitMQ (section <c>RabbitMq</c>). When no host is configured
    /// it falls back to an in-memory bus so a single service can run without a broker.
    /// </summary>
    public static IServiceCollection AddTrailHubMessaging(
        this IServiceCollection services,
        IConfiguration configuration,
        Action<IBusRegistrationConfigurator>? configureConsumers = null)
    {
        var host = configuration["RabbitMq:Host"];

        services.AddMassTransit(bus =>
        {
            // Queue names include the consumer's namespace (which names the service). Without it, two services with a
            // consumer of the same class name share one queue and each event reaches only one of them.
            bus.SetEndpointNameFormatter(new KebabCaseEndpointNameFormatter(includeNamespace: true));
            configureConsumers?.Invoke(bus);

            if (string.IsNullOrWhiteSpace(host))
            {
                bus.UsingInMemory((context, cfg) => cfg.ConfigureEndpoints(context));
                return;
            }

            bus.UsingRabbitMq((context, cfg) =>
            {
                cfg.Host(host, configuration["RabbitMq:VirtualHost"] ?? "/", h =>
                {
                    h.Username(configuration["RabbitMq:Username"] ?? "guest");
                    h.Password(configuration["RabbitMq:Password"] ?? "guest");
                });
                cfg.UseMessageRetry(r => r.Exponential(5, TimeSpan.FromSeconds(1), TimeSpan.FromMinutes(1), TimeSpan.FromSeconds(2)));
                cfg.ConfigureEndpoints(context);
            });
        });

        // Start the bus before other hosted services run, so they can publish on startup.
        services.Configure<MassTransitHostOptions>(o => o.WaitUntilStarted = true);
        services.AddScoped<IEventPublisher, MassTransitEventPublisher>();
        return services;
    }
}
