namespace TrailHub.BuildingBlocks.Application;

/// <summary>
/// Publishes integration events to other services through the message bus. The event is written to the service's outbox
/// table by the next <see cref="IUnitOfWork.SaveChangesAsync"/> and delivered after that, so it is sent if and only if
/// the change it announces was saved. Always publish before saving: an event published after the last save is lost.
/// </summary>
public interface IEventPublisher
{
    Task PublishAsync<TEvent>(TEvent integrationEvent, CancellationToken cancellationToken)
        where TEvent : class;
}
