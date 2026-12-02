using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace TrailHub.Gateway;

internal static class RateLimitExtensions
{
    private const int UserPermits = 300;
    private const int AddressPermits = 1200;

    /// <summary>
    /// Two limits per minute: one per signed-in user (or per address for everyone else) on the API routes, and a higher
    /// one per address on everything, since many users can share an address. Never keyed on anything the caller can
    /// make up, like an unverified token: each new value would start with a fresh allowance.
    /// </summary>
    public static void AddRateLimits(this WebApplicationBuilder builder)
    {
        var userPermits = builder.Configuration.GetValue("RateLimits:PerUserPerMinute", UserPermits);
        var addressPermits = builder.Configuration.GetValue("RateLimits:PerAddressPerMinute", AddressPermits);

        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context => PerMinute(Address(context), addressPermits));
            options.AddPolicy("per-client", context => PerMinute(
                context.User.FindFirst("sub")?.Value is { Length: > 0 } userId ? $"user:{userId}" : $"address:{Address(context)}",
                userPermits));
        });

        // If a token can't be checked (expired, forged), carry on as anonymous; the service answers 401.
        builder.Services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
        {
            options.Events ??= new JwtBearerEvents();
            options.Events.OnAuthenticationFailed = context =>
            {
                context.NoResult();
                return Task.CompletedTask;
            };
        });
    }

    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(
            key,
            _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });

    /// <summary>One IPv6 customer usually holds a whole /64, so those count as one address.</summary>
    private static string Address(HttpContext context)
    {
        if (context.Connection.RemoteIpAddress is not { } address)
        {
            return "unknown";
        }

        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        return address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6
            ? new IPAddress([.. address.GetAddressBytes()[..8], .. new byte[8]]).ToString()
            : address.ToString();
    }
}
