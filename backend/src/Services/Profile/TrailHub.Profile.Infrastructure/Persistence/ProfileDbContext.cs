using Microsoft.EntityFrameworkCore;
using Npgsql;
using TrailHub.BuildingBlocks.Application;
using TrailHub.BuildingBlocks.Application.Exceptions;
using TrailHub.BuildingBlocks.Infrastructure.Messaging;
using TrailHub.Profile.Domain.Profiles;
using TrailHub.Profile.Infrastructure.Persistence.Configurations;

namespace TrailHub.Profile.Infrastructure.Persistence;

public sealed class ProfileDbContext(DbContextOptions<ProfileDbContext> options) : DbContext(options), IUnitOfWork
{
    public DbSet<UserProfile> Profiles => Set<UserProfile>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("profile");
        modelBuilder.ApplyConfiguration(new UserProfileConfiguration());
        modelBuilder.AddTrailHubOutbox();
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        try
        {
            return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Nothing was saved; drop the rejected changes (and their queued events) so the caller can read what won.
            ChangeTracker.Clear();
            throw new ConflictException("Profile.AlreadyExists", "This profile was created by another request.");
        }
    }
}
