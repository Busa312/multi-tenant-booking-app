

import type {
  AppointmentStatus,
  AppointmentSummary,
  TenantUserRole,
  Visit,
  VisitSlot,
  NoShowHistory,
  ServicePlace,
  VisitPlace,
} from "./entities";
import type { TenantColors } from "./colors";
import type { AutoTranslated, LocalizedText } from "./i18n";
import type { PlanName } from "./plans";

export interface UpdateTenantColorsRequest {
  colors: TenantColors;
}

/**
 * R160: which languages the public site publishes in.
 *
 * The first entry is the tenant's default locale — the one the plain `name`
 * columns hold — so it cannot be removed here. Changing *which* language is
 * default would mean moving every stored string between columns, which is a
 * migration, not a checkbox.
 */
export interface UpdateTenantLocalesRequest {
  enabledLocales: string[];
}

// R220: owner-only booking rules
export interface UpdateTenantBookingRulesRequest {
  maxVisitGapMinutes?: number;
  minBookingNoticeMinutes?: number;
  maxBookingAdvanceDays?: number;
  changeCutoffHours?: number;
  // R440
  customersChooseProfessional?: boolean;
  // R610: one of REMINDER_HOURS_OPTIONS
  reminderHoursBefore?: number;
  // R630: one of TRAVEL_BUFFER_OPTIONS
  travelBufferMinutes?: number;
  // R630: an amount like "10" or "7.50"; "0" or empty = no fee
  homeVisitFee?: string | null;
}

export interface UpdateTenantCopyRequest {
  title?: string;
  titleI18n?: LocalizedText;
  description?: string;
  descriptionI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
}

/**
 * Phone verification, the step before a public booking is taken. SMS delivery
 * is mocked today, so `devCode` carries the code back instead — see
 * StartVerificationResponse.
 */
export interface StartVerificationRequest {
  phoneNumber: string;
}

export interface StartVerificationResponse {
  expiresAt: string;
  /**
   * The code itself, present ONLY while no SMS provider is configured. It
   * disappears once delivery is real, and nothing should depend on it beyond
   * showing it during development.
   */
  devCode: string | null;
}

/**
 * 429 from start-verification: a code went to this number under a minute ago.
 * That code still works; a new one can be asked for after `retryAfterSeconds`.
 */
export interface OtpCooldownResponse {
  code: "otp_cooldown";
  retryAfterSeconds: number;
}

export interface VerifyPhoneRequest {
  phoneNumber: string;
  code: string;
}

export interface VerifyPhoneResponse {
  /** Single-use, short-lived, and bound to the number it was issued against. */
  verificationToken: string;
}

export interface CreateAppointmentRequest {
  // R210: one to five, in the order they'll be performed
  serviceIds: string[];
  // R200: one entry per service, aligned with `serviceIds` — a professional id,
  // or "any". The booking flow sends the ids from the chosen VisitSlot, so the
  // visit booked is exactly the plan the customer was shown.
  professionalIds: string[];
  // R150: required when the tenant has locations
  locationId?: string;

  date: string;
  time: string;
  userName: string;
  phoneNumber: string;
  // R250: the hold taken when the time was picked. Optional — a booking without
  // one (or with an expired one) still goes through while the time is free.
  holdId?: string;
  // R630: where; at the customer's address, the address is required
  place?: VisitPlace;
  customerAddress?: string;
  customerAddressDetails?: string;
  customerAddressNote?: string;
  /** From VerifyPhoneResponse — proves this phone number was verified. */
  verificationToken: string;
}

export interface CreateAppointmentResponse {
  visit: Visit;

  manageUrl: string;
  /** R270: the link was texted to the verified phone; false while SMS is mocked. */
  linkTexted: boolean;
}

export interface RescheduleAppointmentRequest {
  date: string;
  time: string;
}

export interface AvailabilityQuery {
  serviceIds: string[];
  // R200: aligned with serviceIds; each a professional id or "any". Omitted =
  // "any" for every service.
  professionalIds?: string[];
  // R150: narrows candidates to that branch's professionals (plus those at every branch)
  locationId?: string;
  date: string;
  // R250: the asker's own hold, so the time they're holding stays on their list
  holdId?: string;
  // R630: omitted = at the business
  place?: VisitPlace;
}

/** R640: booking by time first — when anything at all can start on a day. */
export interface OpenStartsQuery {
  date: string;
  // R150: that branch's professionals (plus those at every branch)
  locationId?: string;
  // R250: the asker's own hold, so the time they're holding stays on their list
  holdId?: string;
  // R630: omitted = at the business
  place?: VisitPlace;
}

/** R640: what can still be booked at one chosen start, given the services picked so far. */
export interface StartFitQuery {
  date: string;
  /** HH:mm on the salon's clock. */
  time: string;
  /** Picked so far, in order; may be empty. */
  serviceIds: string[];
  locationId?: string;
  holdId?: string;
  place?: VisitPlace;
}

export interface StartFit {
  /** The services picked so far still fit at that start (true when none are picked). */
  fits: boolean;
  /** Services that could be added after them and still start then (none at the R210 limit). */
  serviceIds: string[];
  /** Professionals free to do all the picked services alone, starting then (none when nothing is picked). */
  professionalIds: string[];
}

/** R250: hold the time just picked while the customer finishes booking. */
export interface HoldSlotRequest {
  serviceIds: string[];
  // R200: aligned with serviceIds — a professional id, or "any"
  professionalIds: string[];
  locationId?: string;
  date: string;
  time: string;
  /** The customer's previous hold, released by this one. */
  replaceHoldId?: string;
  // R630
  place?: VisitPlace;
}

export interface HoldSlotResponse {
  holdId: string;
  expiresAt: string;
  /** The plan actually held — re-planned at hold time, so it can differ from the one shown. */
  slot: VisitSlot;
}

export interface CmsAvailabilityQuery {
  serviceIds: string[];

  professionalId?: string;
  // R150: narrows candidates to that branch's professionals
  locationId?: string;
  date: string;

  appointmentId?: string;
  // R630: a home visit's slots keep travel time free
  place?: VisitPlace;
}

export interface CmsAppointmentListQuery {
  from?: string;
  to?: string;
}

// R370: the home page's numbers, optionally for one branch (R150)
export interface CmsDashboardQuery {
  locationId?: string;
}

/** R370: one tenant-local day of the week ahead. */
export interface DashboardDay {
  /** Tenant-local "YYYY-MM-DD". */
  date: string;
  /** Visits starting that day, not cancelled. A visit split across professionals counts once. */
  bookings: number;
  /** Minutes of non-cancelled appointments assigned to the professionals in scope. */
  bookedMinutes: number;
  /** Their business hours that day minus time off. 0 = nobody works. */
  workingMinutes: number;
}

/** R370: one rolling period, by appointment start time. */
export interface DashboardPeriod {
  /** Visits that weren't cancelled. A visit split across professionals counts once. */
  bookings: number;
  /** Of `bookings`, the ones the customer made online (no staff author). */
  onlineBookings: number;
  /**
   * Every booking made for the period, cancelled ones too: `bookings` plus
   * `cancelled`. The cancellation rate's denominator.
   */
  bookingsMade: number;
  completed: number;
  noShows: number;
  /** Bookings cancelled outright — every part of the visit cancelled. Counted like `bookings`. */
  cancelled: number;
  /** Clients (by phone) whose first non-cancelled appointment falls in this period. */
  newClients: number;
  /** Clients in this period who had been before it. */
  returningClients: number;
  /**
   * Sum of `price` over completed appointments, at the price saved when each
   * was booked. A decimal string like every price; null for a professional login.
   */
  completedValue: string | null;
}

export interface DashboardSummary {
  /** Past appointments still `booked`, oldest first; the first few only — `unmarkedCount` has the total. */
  unmarked: AppointmentSummary[];
  unmarkedCount: number;
  /**
   * R360: bookings in the next 7 days from customers who missed one of their
   * last visits, soonest first; the first few only — `atRiskCount` has the total.
   */
  atRisk: AppointmentSummary[];
  atRiskCount: number;
  /** Today and the 6 days after it. */
  week: DashboardDay[];
  /** The last 30 days, up to now. */
  current: DashboardPeriod;
  /** The 30 days before that. */
  previous: DashboardPeriod;
}

export interface CreateCmsAppointmentRequest {
  serviceIds: string[];

  /** A professional id, or "any": whoever qualified is free then, chosen fairly (R450). */
  professionalId?: string;
  // R150: required when the tenant has locations
  locationId?: string;
  date: string;
  time: string;
  userName: string;
  phoneNumber: string;
  notes?: string;
  // R60: acknowledge the conflicts a 409 named and book anyway
  override?: boolean;
  // R630: where; at the customer's address, the address is required
  place?: VisitPlace;
  customerAddress?: string;
  customerAddressDetails?: string;
  customerAddressNote?: string;
}

export interface UpdateCmsAppointmentRequest {
  date?: string;
  time?: string;
  professionalId?: string;
  // R150: moving an appointment to another branch
  locationId?: string;

  serviceIds?: string[];
  override?: boolean;
  // R630: a different place or address (place changes only for a one-segment booking)
  place?: VisitPlace;
  customerAddress?: string;
  customerAddressDetails?: string | null;
  customerAddressNote?: string | null;
}

// R100: no automatic transition ever happens

export interface UpdateAppointmentStatusRequest {
  status: Exclude<AppointmentStatus, "cancelled">;
}

// "hold" (R250): an online customer is finishing a booking for that time
export type BookingConflictType = "appointment" | "outside_business_hours" | "time_off" | "hold";

// R60: staff may book over any of these

export interface BookingConflict {
  type: BookingConflictType;
  professionalName: string | null;
  // R160
  professionalNameI18n: LocalizedText | null;

  startAt: string | null;
  endAt: string | null;

  detail: string | null;
}

export interface BookingConflictResponse {
  code: "booking_conflict";
  conflicts: BookingConflict[];
  // R360: the record of the customer being booked, shown beside the conflicts
  noShowHistory: NoShowHistory | null;
}

export interface ResendMagicLinkRequest {
  phoneNumber: string;
}

/** R710: email and password are enough; the business is found from them. */
export interface LoginRequest {
  email: string;
  password: string;
  /** Which business, when an earlier answer was a `LoginBusinessChoice`. */
  tenantId?: string;
}

/** R710: one of the businesses an email and password both fit. */
export interface LoginBusiness {
  tenantId: string;
  name: string;
  /** Tells apart two businesses with the same name. */
  subdomain: string;
}

/**
 * R710: the email and password fit several businesses, so nobody is signed in
 * yet: the CMS asks which one and sends the login again with its `tenantId`.
 * Only ever sent to someone who gave the right password.
 */
export interface LoginBusinessChoice {
  businesses: LoginBusiness[];
}

export type LoginResponse = CmsSession | LoginBusinessChoice;

/**
 * R320: what the CMS knows about its own session — never the token, which
 * lives in an httpOnly cookie its JavaScript can't read. Returned by login,
 * set-password and reset-password, and by GET /cms/auth/me.
 */
export interface CmsSession {
  userId: string;
  tenantId: string;
  role: TenantUserRole;
  /** Present only for `professional` logins (R20). */
  professionalId: string | null;
  /** ISO instant; the session ends then at the latest. */
  expiresAt: string;
}

// R160: every `*I18n` map below carries the NON-default locales

export interface CreateServiceRequest {
  name: string;
  nameI18n?: LocalizedText;
  description?: string | null;
  descriptionI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  durationMinutes: number;
  price: string;
  /** R520 */
  priceFrom?: boolean;
  /** R510: null/omitted = uncategorized. A new service goes last in its category. */
  categoryId?: string | null;
  professionalIds: string[];
  /** R630: omitted = at the business */
  place?: ServicePlace;
  /** R630: whether the salon's home-visit fee applies; omitted = yes */
  homeVisitFeeApplies?: boolean;
}

export interface UpdateServiceRequest {
  name?: string;
  nameI18n?: LocalizedText;
  description?: string | null;
  descriptionI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  durationMinutes?: number;
  price?: string;
  /** R520 */
  priceFrom?: boolean;
  /** R510: moving to another category puts the service last there. */
  categoryId?: string | null;

  professionalIds?: string[];
  // R60: deactivation (and reactivation)
  isActive?: boolean;
  /** R630: existing bookings keep their place and fee */
  place?: ServicePlace;
  homeVisitFeeApplies?: boolean;
}

/** R510 */
export interface CreateServiceCategoryRequest {
  name: string;
  nameI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
}

export interface UpdateServiceCategoryRequest {
  name?: string;
  nameI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
}

/** R510: the full new order — every category's id, first to last. */
export interface ReorderServiceCategoriesRequest {
  ids: string[];
}

/** R510: the new order of one category's services (null = the uncategorized ones), first to last — all of them. */
export interface ReorderServicesRequest {
  categoryId: string | null;
  ids: string[];
}

export interface CreateProfessionalRequest {
  name: string;
  nameI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  // R180: omitted or null = works at every location
  locationId?: string | null;
  serviceIds?: string[];
}

export interface UpdateProfessionalRequest {
  name?: string;
  nameI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  locationId?: string | null;
  isActive?: boolean;
  serviceIds?: string[];
}

export interface CreateLocationRequest {
  name: string;
  nameI18n?: LocalizedText;
  addressLine: string;
  addressLineI18n?: LocalizedText;
  city?: string | null;
  cityI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  phone?: string | null;

  latitude?: string | null;
  longitude?: string | null;

  position?: number;
}

export interface UpdateLocationRequest {
  name?: string;
  nameI18n?: LocalizedText;
  addressLine?: string;
  addressLineI18n?: LocalizedText;
  city?: string | null;
  cityI18n?: LocalizedText;
  /** R700 */
  autoTranslated?: AutoTranslated;
  phone?: string | null;
  latitude?: string | null;
  longitude?: string | null;
  position?: number;
  // R190: deactivation (and reactivation)
  isActive?: boolean;
}

export interface UpcomingAppointmentCountResponse {
  count: number;
}

export interface InviteProfessionalRequest {
  email: string;
}

/**
 * R320: the owner turns a professional's CMS login off (every session of it
 * ends at once, and it can't sign in) or back on. The professional record —
 * their calendar and bookings — is unaffected.
 */
export interface SetProfessionalLoginRequest {
  active: boolean;
}

export interface InviteProfessionalResponse {
  tenantId: string;
  tenantUserId: string;
  email: string;
  token: string;
  expiresAt: string;
}

export interface SetPasswordRequest {
  tenantId: string;
  token: string;
  password: string;
}

/** The CMS's languages (R570 added Russian); also the language of its emails and of Flitt's payment page. */
export type CmsLang = "en" | "ka" | "ru";

// R310: always answered the same way, whether or not the account exists
export interface ForgotPasswordRequest {
  email: string;
  /** R310: the CMS's language (a `CmsLang`); the email is written in it. */
  locale?: string;
}

export interface ResetPasswordRequest {
  tenantId: string;
  token: string;
  password: string;
}

export interface CreateTimeOffRequest {
  professionalId?: string;
  startAt: string;
  endAt: string;
  reason?: string;
}

export interface UpsertBusinessHoursRequest {
  professionalId?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  /** R460: marks the professional's weekday off; the times are then ignored. Requires `professionalId`. */
  isDayOff?: boolean;
}

/**
 * R430: the owner's password is either set now (`ownerPassword`) or chosen by
 * the owner through an emailed link (`emailSetupLink: true`) — exactly one.
 */
export interface OnboardTenantRequest {
  name: string;
  timezone: string;
  subdomain: string;
  ownerEmail: string;
  ownerPassword?: string;
  emailSetupLink?: boolean;
}

/** R430: a set-password link for a salon's owner, and whether it reached them. */
export interface OwnerSetupLink {
  email: string;
  emailed: boolean;
  /** Only when it couldn't be emailed: the admin passes it on by hand. */
  url: string | null;
  expiresAt: string;
}

export interface OnboardTenantResponse {
  tenantId: string;
  subdomain: string;
  ownerUserId: string;
  ownerEmail: string;
  /** Null when a password was set. */
  setupLink: OwnerSetupLink | null;
}

// R380
export interface BlockPhoneRequest {
  phoneNumber: string;
  /** Why, for the salon's own reference; never shown to the customer. */
  reason?: string;
}

export interface UnblockPhoneRequest {
  /** Matched however it is spelled ("598 55 05 94" = "+995598550594"). */
  phoneNumber: string;
}

/** R380: 403 from the public booking flow — this salon doesn't take online bookings from the number. */
export interface PhoneBlockedResponse {
  code: "phone_blocked";
}

// R420: the owner's guided setup, in order
export const ONBOARDING_STEPS = ["locations", "hours", "services", "team", "bookings", "site", "live"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export interface OnboardingStep {
  id: OnboardingStepId;
  /** Read from the salon's data ("live": the setup was finished). */
  done: boolean;
  /** The owner chose to skip it for now. */
  skipped: boolean;
}

export interface OnboardingStatus {
  /** Every step, in order. */
  steps: OnboardingStep[];
  /** Finished, or hidden by the owner: the dashboard and the menu stop showing it. */
  dismissed: boolean;
  /**
   * Nothing done, nothing skipped, not dismissed — a salon that hasn't started.
   * The CMS opens the setup for it once.
   */
  firstRun: boolean;
}

export interface UpdateOnboardingRequest {
  skip?: OnboardingStepId;
  unskip?: OnboardingStepId;
  /** true: hide it without finishing; false: show the setup again. */
  dismissed?: boolean;
  /** Finish the setup (the last step). Also hides it. */
  finished?: true;
}

// R430: the platform admin page
export interface AdminLoginRequest {
  email: string;
  password: string;
}

export interface AdminSession {
  email: string;
  /** ISO timestamp the session ends at. */
  expiresAt: string;
}

/**
 * R670: a right password is only the first step. "verify": a code from the
 * authenticator app (or a recovery code) comes next. "enroll": two-step
 * sign-in isn't set up yet — scan this, then type a code to turn it on.
 */
export type AdminLoginResponse =
  | { mfa: "verify" }
  | {
      mfa: "enroll";
      /** For typing into the app by hand (base32). */
      secret: string;
      otpauthUrl: string;
      /** The otpauthUrl as a QR code: a data: URL of an SVG. */
      qrCode: string;
    };

/** R670: the second step — a 6-digit code from the app, or a recovery code. */
export interface AdminMfaRequest {
  code: string;
}

export interface AdminMfaResponse {
  session: AdminSession;
  /** Only when two-step sign-in was just set up: shown once, never again. */
  recoveryCodes?: string[];
  /** Recovery codes not yet used. */
  recoveryCodesLeft: number;
  /** Signed in with a recovery code rather than the app. */
  usedRecoveryCode: boolean;
}

export interface AdminMfaStatus {
  enrolledAt: string;
  recoveryCodesLeft: number;
}

/** R670: a new set of recovery codes needs a current code from the app. */
export interface AdminRecoveryCodesRequest {
  code: string;
}

export interface AdminRecoveryCodesResponse {
  recoveryCodes: string[];
}

export interface AdminTenantSummary {
  id: string;
  name: string;
  subdomain: string;
  timezone: string;
  createdAt: string;
  /** R420: how far the owner got with the guided setup. */
  setup: "in_progress" | "hidden" | "finished";
  /**
   * R660: the account was deleted — offline, restorable until `eraseAt`, when
   * it is erased for good. null = a live salon.
   */
  deletion: { requestedAt: string; requestedBy: AccountDeletionRequester; eraseAt: string } | null;
  /** R730: the owner registered it themselves. null = platform staff created it. */
  selfRegistration: { phone: string | null; termsVersion: string | null } | null;
  /** R480: the salon's subscription. */
  subscription: {
    status: SubscriptionStatus;
    planId: SubscriptionPlanId;
    /** Trial end or paid-through date, whichever is later. */
    accessUntil: string;
    /** null = never paid. */
    paidThrough: string | null;
    free: boolean;
    /** R470: cancelled — no renewal at `paidThrough`; can be undone until then. */
    cancelAtPeriodEnd: boolean;
    /** R500: texts sent this calendar month (salon's clock) — the platform's cost; no salon has a limit. */
    smsThisMonth: number;
  };
}

/** R660: who deleted a business account. */
export type AccountDeletionRequester = "owner" | "admin";

/** R660: what the owner is told before deleting the account. */
export interface AccountDeletionPreview {
  /** Bookings still to come (not cancelled): their customers aren't told. */
  upcomingBookings: number;
  /** Days until the account is erased for good. */
  eraseAfterDays: number;
}

/**
 * R660: the owner deletes the business account. The subdomain is typed again
 * (so the right account goes) and the owner's password proves it's them.
 */
export interface DeleteAccountRequest {
  subdomain: string;
  password: string;
}

export interface AccountDeletionResponse {
  /** When the account will be erased for good, unless restored first (ISO). */
  eraseAt: string;
}

/** R660: the platform admin deletes a salon, typing its subdomain again. */
export interface AdminDeleteTenantRequest {
  subdomain: string;
}

/** R560: the plans an owner can choose now, in page order — read by the marketing site when it builds. */
export interface OfferedPlansResponse {
  plans: SubscriptionPlan[];
}

/** R580: what the marketing site's contact form posts (as an HTML form). */
export interface ContactFormRequest {
  name: string;
  email: string;
  business?: string;
  phone?: string;
  message?: string;
  /** The page's language: "ka" | "en" | "ru". */
  locale?: string;
  /** Honeypot: hidden from people, so anything in it means a bot. */
  website?: string;
}

/** R580: one contact request as the platform admin sees it. */
export interface AdminContactRequest {
  id: string;
  name: string;
  /** null = not given; so with the phone. */
  business: string | null;
  phone: string | null;
  email: string | null;
  message: string | null;
  locale: string;
  createdAt: string;
  /** null = still open. */
  handledAt: string | null;
  /** R690: the Terms of Service and DPA version (YYYY-MM-DD) accepted by sending the form, while the form asked for it; null = it didn't. */
  termsVersion: string | null;
}

export interface AdminUpdateContactRequest {
  handled: boolean;
}

/** R550: a plan as the platform admin sees and edits it. */
export interface AdminPlan extends SubscriptionPlan {
  /** An owner can choose it now. */
  offered: boolean;
}

/** R550: the fields of one plan to change; only what is sent changes. */
export interface AdminUpdatePlanRequest {
  /** The name in English, 1–60 characters. */
  name?: string;
  /** Georgian and Russian names ({"ka": …, "ru": …}); a missing one shows the English name. null clears them. */
  nameI18n?: LocalizedText | null;
  /** GEL per month, e.g. "90.00". */
  price?: string;
  /** null = no limit. */
  maxLocations?: number | null;
  prioritySupport?: boolean;
  offered?: boolean;
}

/** R550: a new plan, added by the platform admin. Its id is made from the English name. */
export interface AdminCreatePlanRequest {
  name: string;
  nameI18n?: LocalizedText | null;
  price: string;
  maxLocations: number | null;
  prioritySupport: boolean;
  offered: boolean;
}

/** R480: free time the platform admin can give a salon. */
export type FreePeriod = "2_weeks" | "1_month" | "2_months";

/** R430/R470/R480: the platform admin grants (or takes back) free use, gives free time, ends a trial, or cancels (or resumes) the subscription. */
export interface AdminUpdateSubscriptionRequest {
  free?: boolean;
  /**
   * Free time, added where the salon's access ends: paid months are pushed back
   * (the next charge with them), otherwise the trial runs longer.
   */
  freePeriod?: FreePeriod;
  /** Ends a running trial now: the salon pays from today (or enters its grace period). */
  endTrial?: boolean;
  /** R470: cancels (or resumes) a paying salon's subscription, as its owner can: it ends with the paid month. */
  cancelAtPeriodEnd?: boolean;
}

// ---- R650, R720: a salon's upcoming bookings, imported from a spreadsheet by the platform admin or the owner ----

/** The file, as the admin page and the CMS send it: checked first (`commit: false`), then imported. */
export interface ImportBookingsRequest {
  fileName: string;
  /** The file's bytes, base64. An .xlsx (the salon's template, or any sheet with its columns) or a UTF-8 .csv. */
  data: string;
  /** false = check only: every row is tried exactly as the import would, then nothing is kept. */
  commit: boolean;
  /** Book over clashes (R60) — overlapping bookings, time off, outside working hours — as staff may. */
  bookOverClashes?: boolean;
}

/**
 * One row's fate. `ready` (checked, would import) and `imported` are the good
 * ones; `duplicate` is already in the calendar (or earlier in the file) and is
 * skipped, so a file can be imported again safely; `clash` imports only when
 * booking over clashes; `error` never does.
 */
export type ImportRowOutcome = "ready" | "imported" | "duplicate" | "clash" | "error";

/** A booking the salon's own setup rules out (a 400 from the booking path). */
export type BookingRefusalCode =
  | "professional_inactive"
  | "service_not_performed"
  | "service_inactive"
  | "service_repeated"
  | "service_home_only"
  | "branch_closed"
  | "professional_other_branch";

/** The whole file can't be used. */
export type ImportFileProblemCode =
  | "file_missing"
  | "file_too_big"
  | "file_old_xls"
  | "file_not_utf8"
  | "file_unreadable"
  | "file_no_sheets"
  | "file_columns_missing"
  | "file_no_rows"
  | "file_too_many_rows";

export type ImportProblemCode =
  | ImportFileProblemCode
  | BookingRefusalCode
  | "date_missing"
  | "date_invalid"
  | "time_missing"
  | "time_invalid"
  | "customer_missing"
  | "customer_too_long"
  | "phone_missing"
  | "phone_invalid"
  | "service_missing"
  | "notes_too_long"
  | "in_the_past"
  | "branch_missing"
  | "unknown_service"
  | "unknown_professional"
  | "unknown_branch"
  | "ambiguous_service"
  | "ambiguous_professional"
  | "ambiguous_branch"
  | "nobody_free"
  | "duplicate_in_file"
  | "duplicate_in_calendar"
  /** The import failed partway: the rows before it are in, this one isn't. */
  | "not_imported"
  | "clash_appointment"
  | "clash_outside_business_hours"
  | "clash_time_off"
  | "clash_hold"
  /** Anything without a code of its own; `values.reason` is the API's English text. */
  | "other";

/**
 * R720: one thing wrong with a file or a row, by code, so the CMS can say it
 * in the reader's language. `values` fill the text's placeholders;
 * `file_columns_missing` lists column keys, comma-separated.
 */
export interface ImportProblem {
  code: ImportProblemCode;
  values?: Record<string, string | number>;
}

/** 400 when the file as a whole can't be used. */
export interface ImportFileErrorResponse {
  code: "import_file";
  message: string;
  problem: ImportProblem;
}

export interface ImportRowResult {
  /** The spreadsheet's own row number, to find it there. */
  row: number;
  outcome: ImportRowOutcome;
  /** Why, for anything but ready/imported — in English, for the admin page. */
  message: string | null;
  /** The same, by code, for the CMS; empty for ready/imported. */
  problems: ImportProblem[];
  date: string;
  time: string;
  customer: string;
  services: string[];
  /** Who it was (or would be) booked with — chosen at import time when the row left it blank. */
  professional: string | null;
}

export interface ImportBookingsResponse {
  committed: boolean;
  rows: ImportRowResult[];
  counts: Record<ImportRowOutcome, number>;
}

// ---- R470–R490: salons paying the platform ----

/** R550: a plan's id — "early", "early_pro", "standard", "pro", or one made from a new plan's name. */
export type SubscriptionPlanId = string;

/**
 * Derived, never stored (R480): free (granted by the platform), trial, active
 * (paid through a future date), past_due (in the grace period after the trial
 * or paid month ended unpaid), lapsed (grace over, or cancelled and ended).
 */
export type SubscriptionStatus = "free" | "trial" | "active" | "past_due" | "lapsed";

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  /** R550: the name in English; show it through planName(), which picks the reader's language. */
  name: string;
  /** Georgian and Russian names; a missing one falls back to `name`. */
  nameI18n: LocalizedText | null;
  /** GEL per month, two decimals. */
  price: string;
  /** R540: active locations the plan allows; null = no limit. Texts are unlimited on every plan (R500). */
  maxLocations: number | null;
  prioritySupport: boolean;
}

/** R540: the API's 403 body when a plan doesn't allow another active location. */
export interface PlanLocationLimitResponse {
  code: "plan_location_limit";
  message: string;
  /** Active locations the plan allows. */
  limit: number;
}

export type SubscriptionPaymentKind = "signup" | "renewal" | "card";
export type SubscriptionPaymentStatus = "pending" | "approved" | "declined" | "expired";

export interface SubscriptionPaymentSummary {
  id: string;
  orderId: string;
  kind: SubscriptionPaymentKind;
  planId: SubscriptionPlanId | null;
  /** The plan paid for, named (R550) — it may no longer be one the salon can choose. null for a card change. */
  plan: PlanName | null;
  /** GEL, two decimals. */
  amount: string;
  status: SubscriptionPaymentStatus;
  periodStart: string | null;
  periodEnd: string | null;
  cardMasked: string | null;
  failureReason: string | null;
  createdAt: string;
}

export interface SubscriptionOverview {
  status: SubscriptionStatus;
  planId: SubscriptionPlanId;
  /** A switch that takes effect at the next renewal. */
  nextPlanId: SubscriptionPlanId | null;
  trialEndsAt: string;
  /** End of the last paid month; null = never paid. */
  paidThrough: string | null;
  /** When booking pauses if nothing is paid (past_due), else null. */
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  bookingPaused: boolean;
  card: { masked: string; brand: string | null } | null;
  /** What the owner can choose now — the current plan included even if no longer offered. */
  plans: SubscriptionPlan[];
  /** Newest first. */
  payments: SubscriptionPaymentSummary[];
  /** false = no payment provider configured here: nothing can be paid. */
  billingAvailable: boolean;
  /** R540: the salon's active locations, and how many it may have now (null = no limit). */
  activeLocations: number;
  locationLimit: number | null;
}

/** Back from Flitt's page: that payment as it stands now, and the subscription after it. */
export interface ConfirmPaymentResponse {
  payment: SubscriptionPaymentSummary;
  subscription: SubscriptionOverview;
}

export interface StartCheckoutRequest {
  planId: SubscriptionPlanId;
}

export interface CheckoutResponse {
  /** Flitt's hosted payment page. */
  checkoutUrl: string;
  orderId: string;
}

export interface UpdateSubscriptionRequest {
  /** Switch at the next renewal (the current plan clears a pending switch). */
  planId?: SubscriptionPlanId;
  cancelAtPeriodEnd?: boolean;
}

/** R620: the CMS languages a push notification can be written in. */
export type PushLocale = "en" | "ka" | "ru";

/** R620: the platform's VAPID public key; null = push isn't configured here, so the CMS hides it. */
export interface PushConfigResponse {
  publicKey: string | null;
}

/** R620: a device's Web Push subscription, as `PushSubscription.toJSON()` gives it, plus the CMS language. */
export interface SavePushSubscriptionRequest {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  locale: PushLocale;
}

export interface DeletePushSubscriptionRequest {
  endpoint: string;
}

/** R620: 409 from saving — this device's subscription belongs to another salon's login; make a fresh one. */
export interface PushEndpointTakenResponse {
  code: "push_endpoint_taken";
}

/** R700: a person's name is spelled in the other alphabet; anything else is translated. */
export type TranslationKind = "text" | "name";

export interface TranslateRequest {
  text: string;
  kind: TranslationKind;
  /** The language the text is in. */
  from: string;
  to: string[];
}

/** By locale; one that couldn't be translated is missing. */
export interface TranslateResponse {
  translations: LocalizedText;
}

export interface TranslationConfigResponse {
  /** Whether texts can be translated; people's names always can. */
  available: boolean;
}

/** R730: a booking site's address (subdomain), suggested or checked. */
export interface RegistrationAddress {
  /** "" when nothing could be suggested. */
  address: string;
  state: "available" | "taken" | "reserved" | "invalid";
}

/** R730: a business owner's registration form. */
export interface StartRegistrationRequest {
  businessName: string;
  subdomain: string;
  email: string;
  password: string;
  phone?: string | null;
  /** R690: the terms version (YYYY-MM-DD) the form showed; sending it is accepting it. */
  acceptedTermsVersion: string;
  /** The language of the emailed code. */
  locale: CmsLang;
}

export interface StartRegistrationResponse {
  /** Names the unfinished registration, with the code, until it expires. */
  registrationId: string;
  expiresAt: string;
  /** Development without a mail provider only: the code that would have been emailed. */
  devCode: string | null;
}

export interface ResendRegistrationCodeRequest {
  registrationId: string;
  locale: CmsLang;
}

/** Answered with a CmsSession: the business exists and its owner is signed in. */
export interface ConfirmRegistrationRequest {
  registrationId: string;
  code: string;
}

export type RegistrationField = "businessName" | "subdomain" | "email" | "password" | "phone" | "terms";
export type RegistrationProblem = "missing" | "invalid" | "reserved" | "taken" | "too_short" | "too_long";

/** 400, or 409 when the address is taken: the field at fault, as codes the CMS words itself. */
export interface RegistrationErrorResponse {
  code: "registration_field";
  field: RegistrationField;
  reason: RegistrationProblem;
  message: string;
}

/** 400: "wrong" can be tried again; "expired" needs a new code. */
export interface RegistrationCodeErrorResponse {
  code: "registration_code";
  reason: "wrong" | "expired";
  message: string;
}
