// The API's request and response types, named for the app. They come from the backend's OpenAPI documents
// (src/api/generated/schemas.ts, made by `npm run api-types`), so a change on the server that the app doesn't
// handle fails the type check instead of showing up as a broken screen. Enums are serialized as strings.
//
// Only what JSON Schema can't say is written out here: tuples ([lat, lon] instead of number[][]), and types the
// app uses for its own data too.
import type { Schemas } from '@/api/generated/schemas';

type Name = keyof Schemas extends infer K ? (K extends `TrailHub.${infer Short}` ? Short : never) : never;
/** A schema by its .NET name without the `TrailHub.` prefix. */
type S<N extends Name> = Schemas[`TrailHub.${N}`];

export type Paged<T> = Omit<S<'BuildingBlocks.Application.PagedResult<TrailHub.Trails.Application.Responses.TrailSummaryResponse>'>, 'items'> & { items: T[] };
export type LatLng = { latitude: number; longitude: number };
export type Bounds = S<'BuildingBlocks.Domain.Geo.GeoBounds'>;
export type ElevationSample = S<'BuildingBlocks.Domain.Geo.ElevationSample'>;

// Trails ----------------------------------------------------------------------------------

export type Difficulty = S<'Trails.Domain.Trails.Difficulty'>;
export type PointOfInterestType = S<'Trails.Domain.Trails.PointOfInterestType'>;
export type TrailCondition = S<'Trails.Domain.Community.TrailCondition'>;
export type TrailSort = S<'Trails.Application.Requests.TrailSort'>;
export type TrailSummary = S<'Trails.Application.Responses.TrailSummaryResponse'>;
export type PointOfInterest = S<'Trails.Application.Responses.PointOfInterestResponse'>;
export type ConditionReport = S<'Trails.Application.Responses.ConditionReportResponse'>;
/** `hiddenBy` is set when the trail is out of Discover (only its author and moderators can still open it). */
export type TrailDetails = S<'Trails.Application.Responses.TrailDetailsResponse'>;
/** Hidden photos only reach their uploader and moderators (`hidden: true`); everyone else doesn't get them. */
export type TrailPhoto = S<'Trails.Application.Responses.TrailPhotoResponse'>;
export type ReportReason = S<'Trails.Domain.Community.ReportReason'>;
export type ModerationItem = S<'Trails.Application.Responses.ModerationItemResponse'>;
export type RoutePoint = S<'Trails.Application.Responses.RoutePointResponse'>;
export type TrailRoute = S<'Trails.Application.Responses.TrailRouteResponse'>;
export type Review = S<'Trails.Application.Responses.ReviewResponse'>;

// Reporting photos and comments --------------------------------------------------------

export type ContentReportReason = S<'Activity.Domain.Feed.ContentReportReason'> & S<'Trails.Domain.Community.ContentReportReason'>;
/** Trail photos share the trail's enum, which also has `Author` (never used for photos). */
export type ContentHiddenBy = S<'Activity.Domain.Feed.HiddenBy'> | S<'Trails.Domain.Trails.HiddenBy'> | null;
export type ModerationAction = S<'Activity.Domain.Feed.ModerationAction'> & S<'Trails.Domain.Community.ModerationAction'>;
export type ContentReport = S<'Activity.Application.Responses.ContentReportResponse'>;
/** `GET /api/trails/moderation/photos`: trail photos with open reports or hidden, most reports first. */
export type PhotoModerationItem = S<'Trails.Application.Responses.PhotoModerationItemResponse'>;
/** `GET /api/activities/moderation`: hike comments and photos with open reports or hidden. */
export type ContentModerationItem = S<'Activity.Application.Responses.ContentModerationItemResponse'>;

// Hikes -------------------------------------------------------------------------------

export type TrackPoint = S<'Activity.Application.Dtos.TrackPointDto'>;
export type ActivitySummary = S<'Activity.Application.Responses.ActivitySummaryResponse'>;
export type ActivityDetails = S<'Activity.Application.Responses.ActivityDetailsResponse'>;
/** What group members see of the track: all of it, without the first/last 200 m, or no map at all. */
export type TrackPrivacy = S<'Activity.Domain.Activities.TrackPrivacy'>;
export type HikePhoto = S<'Activity.Application.Responses.HikePhotoResponse'>;
export type HikeSharing = S<'Activity.Application.Responses.HikeSharingResponse'>;
export type ShareTarget = S<'Activity.Application.Responses.ShareTargetResponse'>;
export type PostAuthor = S<'Activity.Application.Responses.FeedUserResponse'>;
/** `track`: [lat, lon] pairs, simplified and with privacy applied; empty for StatsOnly. */
export type FeedPost = Omit<S<'Activity.Application.Responses.FeedPostResponse'>, 'track'> & { track: [number, number][] };
export type FeedComment = S<'Activity.Application.Responses.CommentResponse'>;
export type FeedPostDetails = Omit<S<'Activity.Application.Responses.FeedPostDetailsResponse'>, 'track'> & { track: [number, number][] };
export type LikeState = S<'Activity.Application.Responses.LikeResponse'>;
export type ActivityTotals = S<'Activity.Application.Responses.ActivityTotalsResponse'>;
export type Statistics = S<'Activity.Application.Responses.HikingStatisticsResponse'>;

// Profile -----------------------------------------------------------------------------

export type Units = S<'Profile.Domain.Profiles.UnitSystem'>;
export type MapStyle = S<'Profile.Domain.Profiles.MapStyle'>;
export type Preferences = S<'Profile.Domain.Profiles.ProfilePreferences'>;
/** `nameConfirmed` is false until the person chooses or keeps their name; the app asks once what to call them. */
export type Profile = S<'Profile.Application.Responses.ProfileResponse'>;
export type Achievement = S<'Profile.Application.Responses.AchievementResponse'>;

// Weather -----------------------------------------------------------------------------

export type HikingSuitability = S<'Weather.Domain.Forecasts.HikingSuitability'>;
export type WeatherCondition = S<'Weather.Domain.Forecasts.WeatherCondition'>;
export type DailyForecast = S<'Weather.Application.Responses.DailyForecastResponse'>;
export type Forecast = S<'Weather.Application.Responses.ForecastResponse'>;

// Trips -------------------------------------------------------------------------------

export type TripStatus = S<'Trips.Domain.Trips.TripStatus'>;
export type TripSummary = S<'Trips.Application.Responses.TripSummaryResponse'>;
export type ChecklistItemKind = S<'Trips.Domain.Trips.ChecklistItemKind'>;
/** `isDone` — personal: whether I've packed mine; shared: whether the person bringing it has packed it. */
export type ChecklistItem = S<'Trips.Application.Responses.ChecklistItemResponse'>;
export type TripMember = S<'Trips.Application.Responses.TripMemberResponse'>;
export type Trip = S<'Trips.Application.Responses.TripResponse'>;

// Trip expenses -----------------------------------------------------------------------------

export type ExpenseCategory = S<'Trips.Domain.Expenses.ExpenseCategory'>;
export type SplitMode = S<'Trips.Domain.Expenses.SplitMode'>;
export type TripPerson = S<'Trips.Application.Responses.PersonResponse'>;
export type Expense = S<'Trips.Application.Responses.ExpenseResponse'>;
export type TripPayment = S<'Trips.Application.Responses.PaymentResponse'>;
/** `net` = paid − share + sent − received; > 0 means others owe this person. */
export type Balance = S<'Trips.Application.Responses.BalanceResponse'>;
export type SettlementSuggestion = S<'Trips.Application.Responses.SettlementSuggestionResponse'>;
export type TripExpenses = S<'Trips.Application.Responses.TripExpensesResponse'>;
export type ExpenseInput = S<'Trips.Application.Requests.ExpenseRequest'>;
export type Currency = S<'Trips.Application.Responses.CurrencyResponse'>;
export type ExchangeRate = S<'Trips.Application.Responses.ExchangeRateResponse'>;

// Groups ------------------------------------------------------------------------------

export type GroupRole = S<'Groups.Domain.Groups.GroupRole'>;
export type GroupSummary = S<'Groups.Application.Responses.GroupSummaryResponse'>;
export type RsvpStatus = S<'Groups.Domain.Groups.RsvpStatus'>;
export type GroupHike = S<'Groups.Application.Responses.GroupHikeResponse'>;
export type Group = S<'Groups.Application.Responses.GroupResponse'>;
export type LiveLocation = S<'Groups.Application.Dtos.LiveLocationDto'>;

// Route planner -------------------------------------------------------------------------

export type PoiKind = S<'Routes.Domain.Routes.PoiKind'>;
export type Accommodation = S<'Routes.Domain.Routes.Accommodation'>;
export type PlanDifficulty = S<'Routes.Domain.Routes.PlanDifficulty'>;
/** As the app sends them (name and kind optional); the server's waypoints fit it too. */
export type RouteWaypoint = S<'Routes.Application.Requests.WaypointRequest'>;
export type TrackStats = S<'Routes.Domain.Routes.TrackStats'>;
export type RouteDay = S<'Routes.Application.Responses.RouteDayResponse'>;
/** `path`: [latitude, longitude, elevation] for every point of the line. */
export type PlannedRoute = Omit<S<'Routes.Application.Responses.RouteResponse'>, 'path'> & { path: [number, number, number | null][] };
export type RouteSummary = S<'Routes.Application.Responses.RouteSummaryResponse'>;
export type Poi = S<'Routes.Application.Models.Poi'>;
export type Place = S<'Routes.Application.Models.Place'>;

// Gear lists ----------------------------------------------------------------------------

export type GearItem = S<'Trips.Domain.Gear.GearItem'>;
/** `id` is a GUID for your own lists, `starter:…` for the built-in read-only ones. */
export type GearList = S<'Trips.Application.Responses.GearListResponse'>;
export type GearSuggestion = S<'Trips.Domain.Gear.GearSuggestion'>;
export type GearFacts = Omit<S<'Trips.Application.Requests.GearSuggestionsRequest'>, 'items'>;

// Notifications -----------------------------------------------------------------------

/** Push switches gate pushes only; the inbox records every category. */
export type NotificationCategory = S<'Notifications.Domain.Notifications.NotificationCategory'>;
/** One inbox item. `targetUrl` is an app path such as `/feed/{id}`, `/trips/{id}/expenses` or `/groups/{id}`. */
export type AppNotification = S<'Notifications.Application.Responses.NotificationResponse'>;
export type NotificationPreferences = S<'Notifications.Application.Responses.PreferencesResponse'>;
export type PushPlatform = 'ios' | 'android';
