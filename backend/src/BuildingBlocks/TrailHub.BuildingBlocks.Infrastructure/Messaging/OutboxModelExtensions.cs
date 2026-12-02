using MassTransit;
using Microsoft.EntityFrameworkCore;

namespace TrailHub.BuildingBlocks.Infrastructure.Messaging;

public static class OutboxModelExtensions
{
    /// <summary>Adds the outbox tables to the context's schema (see <see cref="MessagingExtensions.AddTrailHubMessaging{TContext}"/>).</summary>
    public static ModelBuilder AddTrailHubOutbox(this ModelBuilder modelBuilder)
    {
        modelBuilder.AddInboxStateEntity();
        modelBuilder.AddOutboxMessageEntity();
        modelBuilder.AddOutboxStateEntity();
        return modelBuilder;
    }
}
