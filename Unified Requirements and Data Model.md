This document is a source of truth for both client and tenant side apps. System design and infrastructure should be built based on this document.

## Functional Requirements

### Client side (customer-facing booking site)

- **User** can see information about **Tenant**
- **User** can choose one or more services — at most five per booking (R210)
- **User** can have different professionals perform different services in one booking: the booking becomes a *visit* of back-to-back segments, each with its own professional (R200)
- **User** can see open appointment time slots, filtered by chosen service(s) and duration
- **User** can start a booking with what matters to them — a service, a professional, or a time — and the rest of the choices follow (R640)
- **User** can choose a specific **Professional** to book with, or "any available" — unless the tenant has turned that choice off (R440); "any available" is assigned fairly (R450)
- **User** can choose which **Location** to book at, when the tenant has more than one (R150)
- **User** can view, reschedule, or cancel an existing booking via a magic link (see below) — no account/login required. The link covers the whole visit; rescheduling or cancelling moves or cancels every segment together (R230)
- **User** can read the site in any of the tenant's enabled locales, chosen with a switcher (R160)
- **Tenant** can edit colors and logo for the client side page (via `config_json`)
- **Tenant** can set a public-site title and description, per enabled locale (R170)

**Scope of the public site.** It exists to take a booking. Its whole content inventory is: the
tenant's title/description and logo, the service list, the location list, the booking flow, and
the magic-link management pages — plus one credit line in the footer linking to the platform (R590). Gallery, about-us, team biographies, testimonials and blog are
deliberately *not* part of it — a tenant wanting those has a marketing site elsewhere and links
to this one. This is a product decision, not a deferral.

### Tenant side (CMS)

- **Tenant** can edit service list and service details (name, price, duration, assigned professionals)
- **Tenant** can edit list of professionals
- **Tenant** can edit business hours
- **Tenant** can set the longest gap allowed between two segments of one visit, 0–60 minutes, 0 = strictly back to back (R220)
- **Tenant** can turn off customers choosing a professional, for a business that books services rather than people (R440)
- **Tenant** can block off time (vacation, breaks, holidays) per professional or business-wide
- **Tenant** can book, reschedule, or cancel appointments on a customer's behalf
- **Tenant** can monitor booked appointments (calendar/list view)
- **Tenant** can edit the list of locations (branches) and assign each professional to one (R150)
- **Tenant** can write the public-site title and description, and translate service and location names, per enabled locale (R160/R170); what they write in one language is translated into the others automatically (R700)
- **Professional** can log into the CMS with a restricted role: view/reschedule/cancel their own appointments and manage their own availability (hours, time-off) — cannot edit services, pricing, other professionals, or branding

## Requirement Ids

Code that implements a requirement is tagged with an `// Rxx:` comment naming it, and the test
that pins that behaviour carries the same tag. The ids are stable; they are never renumbered.

`R10`–`R140` were assigned as the CMS and booking engine were built and currently exist **only**
as those code comments — they are not written down here yet, and back-filling them from
`grep -rn "R[0-9]*:" apps packages` is worth doing. The ids this feature introduces:

| id | requirement |
|---|---|
| R150 | A customer picks which location to book at when the tenant has more than one — on the booking site's first step, *Where?*, which lists the branches and, when the business also travels, the customer's address (R630) as one choice, so the flow never asks twice; a branch that can't do the services already chosen is shown but can't be picked. The choice filters the services and professionals offered and is recorded on the appointment. A visit at the customer's address (R630) has no location. |
| R160 | The public site renders in any of the tenant's enabled locales, and the URL decides which: a path with no language prefix (`/book`) is the tenant's default locale, every other enabled locale lives under its code (`/ka/book`). Nothing else is consulted — no cookie, no `Accept-Language` — so one URL always shows one language. Each page declares its canonical URL and its translations (`hreflang`), the switcher is plain links between them, and a prefix that names the default locale or one the tenant hasn't enabled redirects to the unprefixed page. Switching language (or reloading) part-way through a booking keeps the customer's progress; leaving the booking flow for any other page of the site (the logo, the home page, a manage link) ends it, so the next visit to the booking page starts afresh — also after a booking is made. Supersedes the earlier cookie-based choice. |
| R170 | A tenant authors a public-site title and description, per enabled locale. |
| R180 | A professional with no location works at every location. |
| R190 | A location with appointment history is deactivated, never deleted. |
| R200 | A booking of several services may be split across professionals. It is one **visit**: an ordered chain of segments in the order the customer chose them, each segment one ordinary appointment with exactly one professional. Consecutive services by the same professional with no gap between them share one appointment. |
| R210 | A booking covers one to five services, enforced by the API as well as the UI. |
| R220 | `tenant.max_visit_gap_minutes` (0–60, default 30 for a new business) is the longest idle gap allowed between consecutive segments of a visit. The planner always prefers the smallest gap. |
| R230 | The customer manages a visit as a unit: one magic link, and rescheduling or cancelling applies to every segment. Staff in the CMS still act on each appointment separately (a professional sees and edits only their own segment, R20). |
| R240 | The public site never books a segment with no professional. A service nobody performs (at the chosen location) can't be selected online; the old "unassigned" fallback applies only to staff bookings in the CMS. |
| R250 | When a customer picks a time on the public site, the professionals in that plan are **held** for 10 minutes: nobody else is offered that time or can book it. One hold per customer — picking another time replaces it. A hold that has expired doesn't stop the booking while the time is still free. If someone else got there first, the customer is told and shown the times that are still open. In the CMS a hold is a conflict warning like any other (R60). |
| R260 | Two bookings can't both be written for the same time by arriving together. Every write that can create a conflict — a customer booking, a hold, a reschedule, a CMS create or move — is serialized per tenant and local day, and checks availability only once it holds that turn. Staff override (R60) skips the check, not the queue. |
| R270 | No email address is asked for when booking — not on the public site, not in the CMS. The customer's phone is verified by code, and the magic link goes to that phone by SMS (and is shown on the confirmation screen). The number must be one a text can reach — a Georgian mobile (9 digits starting with 5) or a number with its country code — and anything else is refused before a code is sent, on the site and by the API. This supersedes the optional email of R30. |
| R280 | `tenant.min_booking_notice_minutes`: online bookings and reschedules must start at least this long from now: none (the default), 30 minutes up to 2 days, 3–6 days, 1 week or 2 weeks. It has to be shorter than R290's limit, or no day would be left to book. The booking site opens on the first day that can still be booked and offers none before it. |
| R290 | `tenant.max_booking_advance_days`: online bookings and reschedules can't start more than this many days ahead (default 365). |
| R300 | `tenant.change_cutoff_hours`: a customer can reschedule or cancel online only until this many hours before the visit starts (default 48 for a new business); after that the manage page says to contact the salon. Staff in the CMS are bound by none of R280–R300. |
| R310 | A CMS user who forgot their password requests a reset link by email alone (R710). The answer never reveals whether the account exists; the link is single-use, expires in 30 minutes, and using it ends every session of that user. The link is emailed to the account's address, in the language the CMS was showing when it was requested. Someone with logins at several businesses gets one email for each, naming it; each link changes only that business's password. |
| R320 | A CMS session lasts while it is used: it ends after **7 days without any CMS activity** (each request renews it, at most once an hour), so staff using the CMS as an app (R620) stay signed in — and in any case **90 days after signing in**, however active, when they sign in again. CMS sessions can be ended server-side: logging out revokes that session's token, and a password change, a reset or deactivating the login ends all of that user's sessions immediately. The session token lives only in an httpOnly, SameSite=Strict cookie — the CMS's own JavaScript never sees it — and every state-changing CMS request must carry a header a cross-site form can't send. |
| R330 | Every endpoint that can be called without a login, or that guards one (login, password reset, code verification, availability, holds, booking, manage-link actions), is rate limited per client address, and the sensitive ones per account or phone as well. Hitting a limit answers 429. |
| R340 | The public site publishes a privacy policy and terms of use, linked from every page and from the booking form. |
| R360 | Staff see when a booking's customer has missed recent visits. For each appointment the CMS lists, the API reports how many of that phone's last three *finished* visits in the salon (marked *completed* or *no-show*, before that appointment) were no-shows; cancelled and still-booked ones don't count, a visit counts once however many segments it has, and counts as missed only if every segment was. It is derived on read, never stored, and never leaves the salon or reaches the public site. The CMS shows it on the bookings views, the booking's details, the dashboard agenda and the override-conflict warning, and the dashboard lists the next 7 days' bookings from such customers. A customer with no finished visit is not flagged. |
| R370 | The CMS home page shows numbers computed by the API (`GET /cms/dashboard`), following the location tab: past bookings still marked *booked*, which staff can mark *completed* or *no-show* right there (R100); the next 7 days' bookings and occupancy (booked minutes ÷ working minutes, where working minutes are business hours minus time off); and the last 30 days against the 30 before (bookings, no-show and cancellation rates, share booked online, new vs returning clients by phone, and the value of completed appointments). Bookings and cancellations are counted alike — a visit split across professionals once, and cancelled only when every part of it is — so the shown bookings plus the cancelled ones make the cancellation rate's total. A professional login sees only their own appointments and never a money figure. |
| R380 | A salon's owner can block a phone number from booking online, and unblock it. A block is that salon's alone: the number books normally at every other salon, and no salon can see another's list (`blocked_phone`, tenant-scoped with RLS). Numbers are matched however they are typed (spaces, `+`, `00`, or a 9-digit Georgian mobile without its country code). A blocked number is refused when it asks for a verification code — before any SMS is sent — and again when the booking is made, with 403 `phone_blocked`; the site tells the customer to call the salon. Bookings the number already has are untouched and stay manageable by their link, and staff can still book the customer from the CMS, where bookings from a blocked number are marked. |
| R390 | The public home page shows the salon's opening hours for the week, today marked. They are the tenant-wide business hours; a tenant that set none, only per-professional hours, is shown as open from its first active professional's start to its last one's finish. One window per day, closed days shown as closed. The tenant's site also answers `/robots.txt` and `/sitemap.xml` (every public page in every enabled locale; manage links excluded) and serves its own icon. A deployment marked as not for search engines (staging) sends `X-Robots-Tag: noindex, nofollow` with every page, names no sitemap in `robots.txt` and serves an empty one, so test salons never appear in search results. |
| R400 | A customer is identified by phone number in one canonical spelling (`appointment.phone_key`): digits only, a leading `00` dropped, and a 9-digit Georgian mobile given its `995` country code, so `598 55 05 94` and `+995598550594` are one customer. The no-show history (R360), new-vs-returning clients (R370), blocked numbers (R380), the lost-link lookup and the per-phone limits (R330) all match on it. `phone_number` keeps what was typed, for display and for texting. |
| R410 | A salon can put its booking on its own website with an embeddable widget (`packages/widget`) in three sizes: *full* (the whole booking flow inline), *medium* (name, today's hours, the first services with prices, a book button) and *small* (name, today's hours, a book button); medium and small open the full flow in an overlay. The widget frames the salon's booking site (`/embed/{full,medium,small}`, in any enabled locale), so its palette, language, services and every booking rule are the site's own, and it needs no key. Only the embed pages may be framed by other sites; they are not indexed. They tell the host page their height, when to open or close the overlay, and that a booking was made (its start time only — never the manage link). |
| R420 | A salon's owner is guided through setting the salon up, in order: locations, opening hours, services, team, bringing existing bookings in (R720), booking-site look, going live. Every step can be skipped and reopened. Whether a step is done is read from the salon's data (a location exists; tenant-wide business hours exist; an active service; an active professional; any booking; colours or site text saved), never stored; only the skipped steps and whether the setup was finished or dismissed are kept on the tenant. The first time an owner opens the CMS for a salon with nothing set up, the setup opens; until it is finished or dismissed, the dashboard shows the owner its progress. Professional logins never see it. |
| R430 | Platform staff onboard new salons from an admin page served by the API (`/admin`): sign in, create a salon with its owner (name, subdomain, time zone, owner email, and either an initial password — which can be generated — or an emailed link for the owner to set their own), and see every salon with its setup progress. The list can be searched by name or subdomain and narrowed by status (R480's, or deleted, R660), setup progress and the plan paid for, together; each status shows how many salons it would list. The set-password link is single-use and valid for 7 days, like a staff invite (R50); the email is in Georgian and English and names the salon, where to sign in and with which email. If the email can't be sent, the admin is shown the link to pass on by hand. The admin can email the owner a fresh link at any time (an expired link, a lost email, a forgotten password); it replaces any earlier one, and the current password keeps working until the link is used. The admin is not a CMS user: one account, configured in the API's environment (`ADMIN_EMAIL` and a bcrypt `ADMIN_PASSWORD_HASH`); with neither set the page doesn't exist. Its session is a separate httpOnly cookie scoped to `/admin`, revocable, expiring after 2 hours; sign-in is rate limited per address and in total, and state-changing requests need the same anti-CSRF header as the CMS. A business can also register itself (R730); the list says which did, with the phone it left and the terms version it accepted. Subdomains are lowercase letters, digits and hyphens, not reserved (`www`, `api`, `cms`, `admin`, …), and owner passwords meet the CMS's minimum length. |
| R440 | `tenant.customers_choose_professional` (default true): whether customers pick who serves them online. Off — for a business where customers book a service, not a person (a car wash) — the booking site has no professional step and never names who will do the job (time picker, summary, confirmation, manage page); every segment is booked as "any professional" and assigned by R450. The CMS is unchanged: professionals, their hours and services still decide availability, and staff see who is assigned. Independently of the setting, the booking flow leaves out a step with nothing to choose: the services step when exactly one service can be booked (it is picked), the professional step when no chosen service has more than one qualified professional at the chosen location, the *Where?* step when there is only one answer — one branch and nothing at the customer's address, or a branch already chosen by a location's Book button (R150). |
| R450 | "Any professional" is assigned fairly. Among the qualified professionals free for a segment, the one with the lowest share of their working time that day already booked is chosen — booked appointments and other customers' live holds (R250) over working hours minus time off — so a part-timer is filled in proportion to their hours, not first. Ties go to fewer booked minutes, then to an order that rotates daily, so nobody is first in line every day by name. The professional of the previous segment is still preferred for the next one (R200), so a one-person visit stays one appointment. Staff taking a booking in the CMS may choose **Anyone available**: the booking goes to the qualified professional free for all of it at that time, chosen the same way (staff aren't bound by R280–R300); when nobody is free, staff are told to choose someone, and may then book over the clash (R60). |
| R460 | Each professional's week can mark days off, chosen per weekday like the organisation's open days. A professional's weekday is one of: following the organisation's hours (the default; closed when the organisation is closed), their own hours, or a day off — a day off means no bookings with them that weekday even when the organisation is open. Recurring days off are part of the weekly schedule; one-off absences stay time off. |
| R470 | A salon pays the platform a monthly subscription by card, through Flitt's hosted payment page (system_design.md §12b). The owner — never a professional login — picks a plan in the CMS: **Early adopter** (60 GEL, 1 location), **Early Pro** (90 GEL, up to 3 locations) or **Pro** (150 GEL, any number of locations, priority support); **Standard** (90 GEL, 1 location) exists but was held back until SMS reminders shipped (R610, now live): the platform admin offers it through R550 when ready. Texts are unlimited on every plan (R500). The two early plans stop being offered when the early-adopter period ends; a salon on one keeps renewing on it. These are the starting values: the platform admin edits them (R550). Months are paid in advance; the card is saved (Flitt token) and the platform charges it the plan's price on each renewal date. A plan switch takes effect at the next renewal. Cancelling stops the next renewal and can be undone until the paid month ends. The card is replaced by a verification payment that is refunded at once. The owner can **remove the saved card**: it is forgotten, time already paid for is kept, and nothing is charged until a card is added or a month is paid by hand (an unpaid month then runs into R480's grace like any other). A card that can never be charged again is forgotten automatically once the salon has lapsed — a cancelled subscription lapses the moment its paid month ends, an unpaid one when its grace runs out — and paying again saves a card afresh. Only a checkout or a card check saves a card, never a renewal's answer, so a card removed while its renewal was in flight stays removed. Every payment attempt is listed as an invoice with its outcome. No card number ever reaches the platform. |
| R480 | A new salon starts with a 14-day free trial (salons that existed before billing: 14 days from its rollout). Paying during the trial keeps the remaining trial days — the first paid month starts when the trial ends. A salon's status is derived, never stored: *free* (granted by the platform admin, R430), *trial*, *active* (paid through a future date), *past due* (up to 7 days after the trial or the paid month ended without payment; a failed renewal is retried daily) or *lapsed*. The platform admin (R430) can grant free use, give free time — **2 weeks, 1 month or 2 months** — end a trial, and cancel (or resume) a paying salon's subscription exactly as its owner can (R470: it ends with the paid month). Free time is added where the salon's access ends: a salon on paid months (or in the grace after one) has them pushed back, so its next charge moves with them and nothing is charged or invoiced for the free time (grace days so far are forgiven, the free time counting from that day); otherwise its trial runs longer, from its end or from that day if it has ended — so a salon that had lapsed pays as after a trial, and its old card isn't charged when the free time runs out. A free salon has no use for free time. The CMS tells the owner when the trial is ending, when a payment failed and when booking is paused. |
| R490 | A lapsed salon's booking site stops taking new online bookings: it says booking is unavailable, and the API refuses holds and bookings. Everything else keeps working — the CMS (so the owner can pay), staff bookings, and customers' manage links. Paying lifts the pause at once. A server with no payment provider configured pauses nobody, since nobody there could pay. |
| R500 | Texts are **unlimited on every plan**: a salon is never charged per text, never warned about a count, and never blocked from sending — every online booking needs one. Plans carry no allowance, and no app's plans, prices or FAQ mention texts at all — neither a limit nor that there is none. The platform still counts texts for its own costs: a text counts once the SMS provider accepts it, by the SMS parts it is billed as (160 Latin characters per part, 153 each when split); only texts sent on the salon's behalf count — booking codes, booking links and reminders (R610) — and what was sent, and to whom, isn't kept. The platform admin sees each salon's count for the calendar month (in the salon's time zone). Every text is written to fit **one part** in plain Latin: the booking link's text and the reminder (R610) stay within 160 characters for any salon address up to 80 characters (subdomain or custom domain), so a long salon name never doubles the platform's cost. Supersedes the earlier per-plan allowance with extra texts charged at renewal; payments recorded under it keep their columns (`subscription_payment.extra_texts*`), and nothing writes them any more. |
| R510 | Services are grouped into **categories** the salon names (translatable, R160) — e.g. Nails, Lashes, Brows — and the salon sets the order of the categories and of the services in each. The booking site and the CMS show services in that order, under their category's heading; services in no category come last, under a general heading. On the booking site (the home page's price list and the booking flow's service step) each category is a section that opens and closes on a click, so a long list stays easy to scan: several can be open at once; the first is open to begin with, and in the booking flow so is every category holding a service already chosen (a closed one says how many of its services are chosen). With no categories, the services are listed as they are. Deleting a category keeps its services, uncategorized. A price list with options ("3 lengths", "short/long") is entered as one service per option in the same category. |
| R520 | A service's price can be a **starting price**, shown as "from 15 ₾". The amount stored is that starting price; a booking records it (R40), and a booking — or a visit total — that includes a starting price is shown as "from" too, on the booking site, its confirmation, the manage page and in the CMS. The salon settles the final amount in person. |
| R530 | Staff mark a booking *completed* or *no-show* (R100) only once it has started — a no-show can't happen before the appointment, and marking one early would count against the customer's history (R360). The CMS offers both only from the start time on, and the API refuses them before it; putting a booking back to *booked*, and cancelling, stay available any time. |
| R540 | A plan limits how many **active** locations (R150) a salon may have: Early adopter 1, Early Pro 3, Pro any number (R470). Adding a location, or reopening a closed one, beyond the limit is refused with the limit and a pointer to the Subscription page; closed locations don't count, and having no location at all stays allowed. The limit is that of the plan the salon renews on: a switch waiting for the next renewal counts at once (an upgrade's room is usable straight away, the bigger plan being charged at renewal), except after cancelling, when the current plan's limit holds. It doesn't apply on the free trial (nothing has been chosen yet), to a salon the platform admin made free (R430), or on a server with no payment provider (R490's valve: nobody there could upgrade). Paying for a plan, or switching to one, is refused while the salon has more active locations than that plan allows; nothing is ever closed automatically. |
| R550 | The platform admin (R430) manages the plans on the admin page, without a deploy: each plan's name, monthly price, active-location limit (or none), priority support and whether owners can choose it (*offered*); at least one plan stays offered. A plan is named in English, with optional Georgian and Russian names; wherever a plan is shown (the CMS, the marketing site, an invoice) it takes the reader's language and falls back to the English name. Changes apply at once and to salons already on the plan: a new price is charged from each salon's next renewal (the page says so before saving), and the location limit counts straight away. The admin can add a plan (its id is made from its English name; it goes after the others and starts not offered unless ticked) and delete one, but only a plan no salon has ever been on or paid for, never the plan new salons start on (Early adopter) and never the last offered one; a plan that is no longer wanted but has been used is made not offered instead. Every change, addition and deletion is logged. The admin page shows one section at a time (salons, new salon, contact requests, plans), and the salon and contact-request lists are paged. |
| R560 | The platform has its own marketing site (`apps/marketing`, static Astro) on the root domain (`book-it.ge` in production), in Georgian (at `/`), English (at `/en/`) and Russian (at `/ru/`, R570): what the product does, how a business gets started, the plans and their prices, and questions answered. It speaks to service businesses in general, not salons alone, and states only what the product does today. Its product pictures are real screenshots of the CMS and a booking site, taken from a seeded showcase business (Beauty Salon). It never shows a real business's data; it calls the API only while it builds, and its contact form (R580) posts to it. "Get started" leads to registering in the CMS (R730), in the page's language; the contact page (R580) is for questions; "Sign in" goes to the CMS. The plans shown are exactly the ones owners can choose now (R470/R550), under the names the admin gave them (R550): the site reads them from the API (`GET /plans`, public, rate-limited) when it builds, so the page stays static with the prices in its HTML, and a plan change on the admin page asks the host to rebuild it (a deploy hook), so nobody edits the site to follow a price. A build that can't read the plans fails rather than print wrong ones. Staging's copy tells search engines not to index it, as its booking sites do (R390). For search and sharing, each page carries its title, description, language alternates and a preview image for shared links (a card built from the same real screenshot and the page's own headline), plus structured data describing the platform, the product with the plans' monthly prices, and the questions it answers — all built from what the page itself says, so the two cannot disagree. |
| R570 | Russian is the platform's third language, next to English and Georgian. The CMS can be used in Russian (picked from its language menu like the others; a browser set to Russian starts in it), a password-reset email (R310) is written in Russian when the CMS was showing Russian, and Flitt's payment page (R470) opens in Russian. A business's booking site can publish in Russian (R160): it is off until the owner switches it on, so no existing site suddenly shows Russian beside untranslated service names, and its names and texts are translated like the other languages'. The marketing site (R560) has a Russian copy at `/ru/`. Russian text is set in a face that has Cyrillic (the CMS's and marketing site's own fonts have none), downloaded only by pages that show Cyrillic, and every screen is checked in Russian, whose words run longer, so nothing overflows or jumps when the language changes. The set-password email of R430 stays Georgian and English. |
| R580 | A business with a question, or one that wants help getting set up, reaches the platform through the marketing site's **contact page** (`/contact/`, `/en/contact/`, `/ru/contact/`), linked from the header, the phone menu and the footer; "Get started" leads to registering (R730). For those who'd rather write, the page also gives the platform's address, **contact@book-it.ge** (a `mailto:` link), as do the footer and the site's structured data. Its form asks for a name and an email (both required), and optionally the business's name, a phone number and a message, and says the details are used only to reply. It is a plain HTML form (no script, R560) posting to the API (`POST /contact`, public, rate-limited per address, R330); a hidden field that people leave empty and bots fill makes a submission silently go nowhere. The API stores the request and sends the visitor to a thank-you page, or to a page saying it couldn't be sent and asking them to try again. Requests belong to the platform, not a salon (`contact_request`, no `tenant_id`), and are listed newest first on the admin page (R430), where staff mark each one handled or reopen it. From an open request staff can **create the salon** (R430): the new-salon form opens with the business's name (if given), a subdomain suggested from it (Georgian and Russian names spelled in Latin letters) and the owner's email filled in, all still editable, and creating the salon marks the request handled. When `CONTACT_NOTIFY_EMAIL` is set — one address or several, comma-separated (e.g. contact@book-it.ge and a person's own inbox) — each request is also emailed to all of them in one email (Resend, R310's sender). The thank-you and try-again pages aren't indexed. |
| R590 | Every page of a business's booking site (R160) ends its footer with one small credit line linking to the platform's marketing site (R560): "Powered by book-it.ge" in English, "ჯავშნის სისტემა: book-it.ge" in Georgian, "Работает на book-it.ge" in Russian. The link goes to the marketing site's home in the language the visitor is reading, and its text is the platform's bare domain — never a keyword phrase, since the same link appears on every business's site. It is an ordinary link that search engines follow. The pages framed by a business's own website (R410) carry no credit: they bring no footer of their own. The owner cannot remove or change it. Each environment links to its own marketing site (`MARKETING_URL`, the same setting the API uses; production's root domain when unset). |
| R610 | Before each upcoming visit the customer gets **one reminder text** with a link where they confirm they're coming or cancel. **When:** a salon setting, `reminder_hours_before`: off, 2, 12, 24 (the default) or 48 hours before the start. Never at night: a reminder due between 21:00 and 09:00 salon time goes out at 20:00 the evening before, and nothing is sent between 21:00 and 09:00. **Who:** every upcoming, uncancelled booking with a phone number, whether the customer booked online or staff entered it (a staff booking gets a visit and a link when its reminder goes out). Skipped: a booking made after its reminder time had already passed (they just booked), cancelled ones, and numbers the salon blocked (R380). **One per visit:** a visit of several segments (R200) gets one text, timed by its first live segment. Moving a booking (staff or customer) clears both its reminder and its confirmation, so the new time gets its own reminder. **The text** is plain Latin and fits one SMS part (R500) for any salon address up to 80 characters: the date and time in the salon's time zone and a short link (`/m/<token>` on the booking site, which opens the manage page). With a short address it reads `Reminder: Tue 24 Nov 11:45. Confirm or cancel: <link>`; longer addresses get shorter wording, down to `Visit Tue 24 Nov 11:45: <link>`. When the change deadline (R300) has already passed as it goes out — as with the defaults, 24 and 48 hours — it doesn't offer to cancel: `… Please confirm: <link>`. **The link** is the visit's manage link, freshly issued (links are stored only as a hash, as with "resend my link", system design §6): the earlier link stops working and the reminder's is the newest. **Confirm:** the manage page offers "I'll be there" until the start, regardless of the change deadline; it marks every live segment confirmed. **Cancel** is the manage page's own (R230, within `change_cutoff_hours`). **Staff** see a *Confirmed* mark on bookings (day and week views, booking details, dashboard agenda). The status stays *booked*: confirmation is a separate fact, so R100/R530 marking is unaffected. **Delivery:** through the platform's SMS provider when it's configured; without one nothing is sent in production (a reminder would only replace the customer's link), while development logs the text and its link. A failed send is retried on the next pass until the visit starts. Every plan, nothing counted towards the salon (R500). |
| R620 | The CMS is an installable web app (PWA) that can show **push notifications** on a staff member's phone or computer, even while it's closed, when a customer acts online: a new booking from the booking site or widget, a cancellation, and a reschedule made through the customer's manage link (R230). Changes staff make in the CMS notify no one — whoever made them already knows. **Who:** the salon's owner hears about every visit; a professional with a CMS login hears only about visits with a segment of theirs. **Opt-in per device:** each person switches notifications on for the device they're using, from a tap (the browser then asks for permission), and can switch them off again; signing out switches that device off. A login that is turned off, or whose sessions were ended (R320: a password change or reset), stops receiving them until someone signs in on that device again. On iPhone and iPad they work from iOS 16.4, and only once the CMS is added to the Home Screen (Safari → Share → Add to Home Screen), which the CMS explains there instead of offering the switch; Android and desktop browsers work in a normal tab too. **Content:** a short title for what happened, then the customer's first name, the first service and the visit's day and time in the salon's time zone, in the language the CMS was showing when the device was switched on (R570) — never the phone number. Tapping it opens Bookings on that day. **Getting the app:** the CMS's `/install` page, which needs no sign-in, offers what the visitor's browser can do: its own install button (Chrome, Edge, Android browsers), the Add to Home Screen steps (iPhone, iPad), or where to find the install item in the browser's menu; it says the app is for businesses already using the platform. The marketing site (R560) links to it as **Get the app** in the header (wide screens), the mobile menu and the footer, in the page's language. **Delivery** is the browsers' standard Web Push (VAPID keys, no per-message cost); it is best effort: a failed or slow push never delays or fails the customer's booking, and a device the push service reports as gone is forgotten. |
| R630 | Some businesses travel to the customer. Each **service** says where it takes place (`service.place`): *at the business* (the default), *at the customer's address*, or *either* (the customer chooses). **One visit, one place:** the booking site asks *Where?* (at the business, or at your address) only when both are possible — when the salon has bookable services at both places, and the services already chosen (say, from a service's own Book button) can be done at both. Otherwise the one possible place is taken and the step is left out (R440): a salon with nothing at the customer's address never sees it, and a service offered only at the customer's address never offers the business. The services listed are those offered at the chosen place, so a visit's services always share one place. **Branches** (R150) apply only at the business: a visit at the customer's address has no branch, and any professional assigned to its services can take it, whichever branch they work at. **The address** is typed in while booking (street address required; flat/entrance/floor and a note for the professional optional), as free text — no map or address lookup. It is stored on the booking, shown to staff with an "Open in Maps" link, and never put in a push notification (R620) or a text. **Travel time:** a salon setting, `travel_buffer_minutes` (0, 15, 30 — the default —, 45, 60 or 90), kept free before and after every home visit for the professional who goes. The visit itself must fit the professional's working hours; the travel time only has to be free of other bookings, holds and time off, so a home visit can start the moment work does. Each booking keeps the travel time it was booked with (`appointment.travel_minutes`), and every availability and conflict check pads it by that: changing the setting moves no existing booking. **Home-visit fee:** set once for the salon (`tenant.home_visit_fee`, 0 = none), and each service says whether it applies (`service.home_visit_fee_applies`, on by default). A home visit is one trip, so it is charged once when it applies to any of the visit's services; it is snapshotted on the visit's first segment (like prices under R40), shown as its own line in the summary, the manage page and the CMS, and included in the visit's total. **Staff** create home visits in the CMS too, may change a booking's address there, and see a home mark, the address and the travel time on bookings. A customer reschedule keeps the place, the address and what was snapshotted. Changing a segment's place is refused for a visit of several segments. The address is personal data like the rest of the booking (RLS, per salon), and the privacy notice says so. |
| R640 | A customer chooses **how to start** a booking on the site: **by service** (what's done, then who and when — the flow as it was), **by professional** (who, then what and when) or **by time** (when, then what and who). The question *How would you like to book?* comes right after *Where?* (the branch or the customer's address, one step: R150/R630), and the steps after it follow the choice. **By professional:** one person for the whole visit, chosen from everyone at the branch who does something bookable at the place (no "any available" here); only their services are listed, a person with one service has it picked, and only their times are offered. **By time:** a day and a start time come first — every start at which at least one service could begin, for whoever does it; then only the services that can start then are listed, and each one ticked narrows what can follow it (the visit still runs back to back, R200/R220); then *Who with* offers "any available" and the people free for the whole visit at that time. The time is planned and held (R250) when the details step is reached; if it has gone meanwhile, the customer is sent back to the times with the same message as R250. Choosing another time, day or branch clears what was chosen after it. **Which ways are offered:** by service always; by professional when customers choose professionals (R440) and more than one person can be booked; by time when there is more than one service or more than one person to choose. With one way left — or when a service's own Book button already chose — the question isn't asked (R440). No salon setting. |
| R650 | The platform admin (R430) can bring a business's **upcoming bookings** in from a spreadsheet, for a business moving from paper or another system. Each business has its own **template** (.xlsx) to download from its row on the admin page: one row per booking — date (day.month.year), start time, customer name, phone, one to three services in the order done, the professional (empty = whoever is free then, chosen as R450 chooses), the branch (only for a business with several; otherwise the only one, or where the named professional works) and notes — with dropdowns of that business's own services, professionals and branches, and instructions in English and Georgian. The admin uploads the filled-in file (the template, any .xlsx with its columns — headers in English, Georgian or Russian, in any order — or a UTF-8 CSV), and it is **checked first**: every row is tried exactly as the import would try it, then nothing is kept, and each row is shown as ready, a clash, already there or a problem, with why. Then the admin imports. Each booking is entered as if the owner had booked it in the CMS (a staff booking: R70, counted as such by R370): the same rules — services the professional performs, the branch, the day lock of R260 — and the duration and price of the business's services (R40). A clash (R60: another booking, time off, outside working hours) is reported, and booked over only when the admin chooses to, as staff may. Never guessed: a name the business doesn't have, or that two things share; a date that isn't one; a phone that can't be texted (R400 matches customers by it, R610 reminds them on it); a booking in the past (only upcoming ones are imported); a service done only at the customer's address (imported bookings are at the business, R630). A booking already in the calendar — the same phone at the same start — or earlier in the same file is skipped, so a file can be imported again after fixing some rows. A business open for bookings stays open meanwhile: checking a file never makes a customer wait, and importing holds only the day being written. Should an import stop partway, the rows already in stay in, the others are shown as not imported, and importing the file again adds only those. At most 1000 bookings per file. Nothing is texted on import; reminders (R610) follow as for any booking. Every import is logged. The owner can do the same for themselves (R720). |
| R660 | A business account can be **deleted** — by its owner in the CMS (on the Subscription page, typing the business's subdomain again and their own password; professional logins never can) or by the platform admin (R430, typing its subdomain). Deleting takes it offline at once: the booking site stops answering, every login and session of the business ends and no one can sign in, staff devices stop getting alerts (R620), nothing renews and the saved card is forgotten (R470). Before deleting, the owner is told this, when it will be erased for good, and how many bookings are still to come — their customers aren't told, so the owner tells them — and, with paid time left, that it isn't refunded and that cancelling instead (R470) keeps it to the end of the month. For **30 days** nothing else is removed and the platform admin can **restore** it (the admin page lists it as deleted, with the day it will be erased); its logins then work again, its card has to be added again. After 30 days the business is **erased for good**: every booking, customer detail, service, professional, login, setting and record of it goes, except its **invoices** (R470), which are copied first to the platform's own archive (`invoice_archive`: the business's name and subdomain, amounts, dates, status, masked card — no customer data) for the platform's records. Signing in to a deleted account with the right password says it was deleted and the day it will be erased, and where to write to get it back (contact@book-it.ge); a wrong password says only that it is wrong, and no password-reset email is sent. The erasing runs hourly in the API. |
| R670 | The platform admin page (R430) asks for a **second step** at every sign-in: after the right password, a 6-digit code from an **authenticator app** (TOTP, RFC 6238: Google Authenticator, 1Password, Authy and the like) or one of ten **one-time recovery codes**. A password alone opens no session. The first sign-in sets it up: a QR code (and the key, to type by hand) to scan, then a code from the app to prove it, then the recovery codes, shown once. Each code works once, codes from a step either side of now are accepted for clock drift, five wrong codes end the attempt (back to the password), and the step is rate limited like the sign-in (R330). The secret is kept encrypted with a key derived from the server's signing secret, the recovery codes only as hashes. On the admin page's Security section the admin sees since when it's on and how many recovery codes are left, and can make a new set by typing a current code from the app. Sessions from before R670 stop working. If the phone and the recovery codes are both lost, it is reset on the environment's database (`DELETE FROM admin_mfa;`) and set up again at the next sign-in. |
| R680 | What the platform keeps, and for how long. **Bookings:** two years after a booking starts, the customer's details are removed from it — name, phone, email, address and notes — and the booking is marked anonymized; its date, services, professional, branch, price and status stay, so the business keeps its history and statistics, but nothing in it identifies the customer any more. The CMS shows such a booking as "customer details removed". A customer's no-show history (R360) and returning-customer counts (R370) therefore reach back two years at most. **Invoices** (R470, and an erased business's archived ones, R660) are kept through the sixth full year after the year they were issued (Tbilisi calendar) and deleted on 1 January of the seventh — an invoice from 2026 goes on 1 January 2033. A deleted account is erased 30 days after deletion (R660). Both run once a day in the API. The booking sites' privacy policy (R340) says so. |
| R690 | The marketing site publishes the platform's **legal documents**, each in Georgian (at the site's root), English (`/en/`) and Russian (`/ru/`): the **Privacy Policy for Businesses** (`privacy-policy/business/`: the platform as controller of business, staff, billing and contact-form data), the **End Customer Privacy Notice** (`privacy-policy/customers/`: the business as controller, the platform as its processor), the **Data Processing Agreement** (`legal/data-processing-agreement/`, part of the terms), the **Terms of Service** (`terms/`, including the refund rules: no refunds for part of a month, full refunds for duplicate charges, charges after cancelling and our errors, a proportional refund or free time for more than 24 hours of outage in a month caused by us) and the **Cookie Policy** (`cookies/`: only necessary cookies, so no consent banner). They name the operator (Besarioni Gadelia, individual entrepreneur, identification code 01017049611, Lubliana Street 44, Tbilisi) and state only what the product does today: the retention of R660 and R680, the providers and where they keep data. Every page's footer links to all five, and they are in the sitemap. Each booking site's privacy policy (R340) says what the End Customer Privacy Notice says, with the business's name. **Acceptance:** a business accepts the Terms of Service and the DPA by registering (R730: a box to tick, with links to the documents; the version is kept on the tenant); a business whose account the platform sets up (R430) accepts them, as the terms say, when the account is set up or first used. The contact form (R580) only links to the Privacy Policy for Businesses. It used to accept the terms too: requests from then keep the version accepted (`contact_request.terms_version`), which the admin page shows. A customer accepts the booking site's terms of use, and is pointed to its privacy policy, by confirming their phone number: the line says so beside the number and again where the code is entered. The texts are drafts for legal review. |
| R700 | **Automatic translation.** The owner writes a translatable text (R160) in any one of the site's languages, the main one or not; when they leave the field, the languages it has no text in are filled in by machine translation — Google Cloud Translation's classic neural model, never a language model. People's names are only spelled in the other alphabet, by the API itself, and are never sent out; a name with a letter it can't spell is left for the owner to write. **What the owner sees:** one line above the fields says what is happening (translating, done and which languages to look over, failed with a retry), and an automatic text is marked "Automatic" until the owner changes it; from then on it is theirs. An automatic text follows its original when that changes. The owner's own text is never replaced unasked: when its original changes, the form says it was kept and offers to replace it. Which language was written first is remembered with the text, so this holds when the form is opened again. A failed translation is said before saving, and saving again goes through without it (visitors then see the main language). A translation longer than its field takes is shown for the owner to shorten; saved as it is, it is left out the same way. **Alphabets:** each language's form takes only that language's letters, plus digits, punctuation and symbols, so text can't land under the wrong language; text saved before this rule stays and can be edited. Applies to services, categories, professionals, locations and the booking site's title and description. Limited to 400 texts per business per day. Without a translation key configured, only names are filled in and the other texts are typed by hand. |
| R710 | **Signing in to the CMS takes an email and a password**, nothing else: nobody has to know their business's address. One email can have logins at several businesses (a stylist working at two), each with its own password. When the email and password fit one business, the person is in; when they fit several, they choose from those — name and address — and only someone who gave the right password ever sees that list. Failed attempts are counted per business (R330), never per email: otherwise a business owner could give a stranger's email a login of their own and clear the count between guesses at the stranger's password. Someone who signs in at one of their businesses isn't locked out of another whose password differs, however often they do. At most 20 businesses are looked at per email: those it owns first, then its staff logins from the oldest, so nobody can crowd out a person's own business by adding their email to others. An email nobody has answers, and locks, exactly like a wrong password. Emails are stored in lowercase, so one typed with a capital still signs in. The business's address (subdomain) is only its booking site's. |
| R720 | **An owner can import their own upcoming bookings** from Excel or CSV, exactly as the platform admin can for them (R650: the same template, rules, check before import and limits). It's opened from the Bookings page and is an optional step of the setup guide (R420), after services and team, since the file has to use their names. Choosing a file checks it at once and saves nothing; the owner sees each row's result, those needing attention first, and then imports. Clashes are booked over only when the owner says so. Everything is in the CMS's language, problems included; the template's texts are in English and Georgian, or English and Russian for a CMS in Russian. Owners only: an import writes to everyone's calendar. |
| R730 | **A business can register itself**, in the CMS (`/register`, in the three languages): its name, its booking site's address, an email, a password, optionally a phone number, and accepting the terms (R690). The address is suggested from the name (Georgian and Russian names in Latin letters), always a free one, and can be changed; the form says at once whether a typed one is free. It is always the one made from the name as sent, and is shown once more beside the code, since it can't be changed later. It answers only directly under the platform's own domain, never on another business's. A **6-digit code** is then emailed, and the business is created only once it's entered: with a 14-day trial (R480), live at once, its owner signed in and in the setup guide (R420). The code works for 30 minutes and five guesses; another can be asked for after a minute, five an hour per email. If creating the business fails on our side, the same code can be entered again. Until then nothing is kept but the unfinished form, for 30 minutes and with the password hashed. An email that already has logins may register another business (R710); the form never says whether it has any. The time zone is Asia/Tbilisi. Platform staff (`CONTACT_NOTIFY_EMAIL`) get an email for each new business and see it marked on the admin page (R430), where they can still add businesses themselves. Texts are not capped (R500): instead staff get **one email when a self-registered business has sent more than 300 SMS during its trial**, and decide. |

## Booking Access — Magic Link

Resolves the open question "should User log in to book an appointment?" — decision: **no login system**. Instead, each customer booking (a `Visit`, R200) gets a single-use-context access token.

**Flow**

1. Customer books an appointment (name + a verified phone number — no account, no email, R270).
2. Server generates a random, high-entropy token, stores its hash on the `Visit` row, and sets an expiry (end of the visit's last segment + 24h grace period).
3. Server texts the link to the verified phone (`https://{tenant-domain}/manage/{token}`) and shows it on the confirmation screen.
4. Visiting that link authorizes read/reschedule/cancel actions against that one visit only (all of its segments, together — R230) — it does not authenticate a customer identity or grant access to other bookings.
5. The link stays the same for the life of the visit. Rescheduling — by the customer, or staff moving a segment in the CMS — keeps the token and only moves its expiry to the new end + 24h, so the link already texted keeps working and no new SMS is sent. (Rotating on every move was dropped: it only guarded against someone who already held the link, who could reschedule or cancel anyway, and it cost an SMS per move and stranded customers whose booking staff had moved.) The token is replaced only by lost-link recovery, below.

**Recovering a lost link**: customer enters their phone number on a "resend link" page; server looks up upcoming, non-cancelled appointments for that phone number and texts fresh tokens to that number. Rate-limit this endpoint (phone-number enumeration risk).

## CMS Access & Roles

The CMS is single shared deployment, tenant-scoped via JWT (per project architecture). Within a tenant, two roles:

- **owner**: full access — services, pricing, professionals, hours, branding/config, all appointments, staff logins. Exactly one `owner` per tenant.
- **professional**: restricted — own appointments (view/reschedule/cancel), own hours and time-off only. No access to pricing, other professionals' data, or branding. A tenant can have any number of `professional` logins.

Deactivating a `Professional` (business record) does not automatically disable their `TenantUser` login — the owner deactivates the login by hand as a separate step. No cascade automation between the two.

Login identity is separated from the business-facing `Professional` record (a `Professional` can exist without ever logging in — e.g. a stylist whose schedule the owner manages directly). `TenantUser` holds credentials + role and optionally links to a `Professional` row when role is `professional`.

JWT claims: `sub` (user id), `tenant_id`, `role`, `professional_id` (present only for `professional` role), `jti` (this session) and `sv` (the user's `session_version`, R320) — the CMS enforces role-based feature access at the API layer, separate from and in addition to Postgres RLS (RLS scopes rows to a tenant; it doesn't know about roles within a tenant, so professional-vs-owner restrictions must be enforced in application logic).

## Non-Functional Requirements

- SEO optimization on the public booking site
- Public site P95 load time target: 300ms under normal traffic (flag: aggressive once per-request tenant/domain resolution is in the path — validate early against the Redis-cached lookup, don't assume it holds under cold cache or custom-domain verification lookups)
- Mobile-first on the client side; easy-to-navigate UI on both apps
- Every table carries `tenant_id` with Row-Level Security — no exceptions, including junction and lookup tables added below

## Out of Scope (for now)

- In-app booking payment collection (see note below) — customers paying salons. Salons paying the platform (R470) is in scope.
- Customer accounts / login
- Client-side template/layout customization by tenant. The tenant controls colors, logo, title and description (all via `config_json`) — the layout itself is fixed.

**Note on payment (confirmed)**: the website is reservation-only. The customer pays in person at the salon after the appointment; no online checkout happens during booking, and `Appointment` carries no payment-status or payment-session fields. Online payment (gateway integration, adapters, etc.) is out of scope for now — not designed here, revisit if/when that work is scheduled.

## Assumptions Made Resolving Prior Conflicts

- **Service ↔ Professional is many-to-many** (a professional can perform several services; a service can be performed by several professionals), via a join table. The two original docs disagreed on this (array-style fields vs. singular FK) — confirm this matches reality before building the schema, since it's the one modeling decision with the biggest schema impact.
- **Time-slots are computed, not stored.** Rather than a granular `Time-slot` row per bookable interval, availability is derived at query time from `BusinessHours` minus existing `Appointment`s minus `TimeOff` blocks. This is what "Tenant can change status of time slots" is modeled as below (create/remove a `TimeOff` block) rather than a giant pre-generated slot table.
  The one stored exception is `SlotHold` (R250): short-lived rows that read as busy time while a customer finishes booking, then expire. They hold a planned visit's segments, not a grid of slots.

## Data Model

All tables include `tenant_id uuid` + RLS policy scoping to the current tenant, even where not repeated below.

### Tenant
| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `name` | text | |
| `timezone` | text | IANA tz, needed for hours/slot math |
| `subdomain` | text, unique | e.g. `acme` for `acme.platform.ge` |
| `custom_domain` | text, unique, nullable | CNAME target |
| `domain_verified_at` | timestamptz, nullable | null until DNS TXT verification passes |
| `config_json` | jsonb | theme/presentation config (colors, logo, copy) |
| `max_visit_gap_minutes` | smallint, default 30 | R220: longest gap between visit segments, 0–60. A booking rule, so a column rather than `config_json` |
| `min_booking_notice_minutes` | smallint, default 0 | R280: 0–20160 (two weeks) |
| `max_booking_advance_days` | smallint, default 365 | R290: 1–365 |
| `change_cutoff_hours` | smallint, default 48 | R300: 0–168 |
| `travel_buffer_minutes` | smallint, default 30 | R630: kept free before and after each home visit: 0, 15, 30, 45, 60 or 90 (CHECK) |
| `home_visit_fee` | numeric(10,2), default 0 | R630: charged once per home visit whose services it applies to; 0 = none (CHECK ≥ 0) |
| `reminder_hours_before` | smallint, default 24 | R610: hours before a visit its reminder text goes out: 0 (off), 2, 12, 24 or 48 (CHECK) |
| `customers_choose_professional` | boolean, default true | R440: false = the booking site never offers or names a professional |
| `deletion_requested_at` | timestamptz, nullable | R660: when the account was deleted. Set = offline (the booking site doesn't resolve, no one signs in); erased 30 days later unless restored (back to null) |
| `deletion_requested_by` | text, nullable | R660: `owner` or `admin`; set exactly when `deletion_requested_at` is (CHECK) |
| `self_registered_at` | timestamptz, nullable | R730: when the owner registered it themselves; null = platform staff created it |
| `contact_phone` | text, nullable | R730: the phone left when registering, for platform staff |
| `terms_version` | text, nullable | R690/R730: the terms version (YYYY-MM-DD) accepted when registering |
| `sms_alert_sent_at` | timestamptz, nullable | R730: when staff were told it sends many texts in its trial |
| `created_at` | timestamptz | |

### Localized content (convention)

Tenant-authored text that customers read is stored twice: the **plain column holds the default
locale** (`config_json.enabled_locales[0]`) and stays a normal, queryable, indexable column; a
sibling `*_i18n jsonb` column holds only the *other* locales, as `{"ka": "…"}`. A locale absent
from the map falls back to the plain column.

This is the one narrow exception to "everything queryable is normalized columns, not JSON blobs"
(`system_design.md` §5), and it is bounded: only presentation text is ever stored this way. Nothing
is filtered, sorted or joined on a translation.

Resolution is done by the *frontends*, never by the API — `apps/api` returns both the plain value
and the map and stays locale-agnostic, so there is exactly one copy of the fallback rule
(`packages/shared-types/src/i18n.ts`) rather than a hand-maintained second copy inside the API.

Columns following this convention: `service.name`, `service.description`, `professional.name`,
`location.name`, `location.address_line`, `location.city`, `service_category.name`, and
`config_json.copy.title` / `.description`.

**Which texts are automatic** (R700) is kept beside them: `auto_translated jsonb` on `service`,
`service_category`, `professional` and `location`, and `config_json.copy.autoTranslated` for the site
texts, as `{"name": {"from": "ka", "auto": ["en", "ru"]}}` — per field, the language the owner wrote in
(null once the site no longer has it) and the languages a machine wrote and the owner hasn't changed.
A field that was never translated is absent; null = no field was. The main language can be among the
automatic ones (the owner may write in another one first).
Only the CMS uses it; the booking site shows automatic and written text alike.

**Which locales a tenant publishes in** is `config_json.enabled_locales`, editable by the owner
(R160). English and Georgian are on by default; Russian (R570) is switched on by the owner. The *first* entry is the tenant's default
locale — the one the plain columns hold — and it cannot be switched off, because every missing
translation falls back to those columns: dropping it would serve text labelled as a language it
isn't written in. Changing which language is default is a data migration, not a setting.

### Location

A tenant's physical branch. A tenant may have none (the common case — a single salon with no
address worth modelling), one, or several.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `name` | text | e.g. "Vake", "Saburtalo" |
| `name_i18n` | jsonb, nullable | non-default locales, per the convention above |
| `address_line` | text | street address as one line |
| `address_line_i18n` | jsonb, nullable | |
| `city` | text, nullable | |
| `city_i18n` | jsonb, nullable | non-default locales, as for the address line — so a translated address doesn't end in the default-language city |
| `phone` | text, nullable | branch phone, shown on the public site |
| `latitude` | numeric(9,6), nullable | for the map link; both coords set or neither. Set in the CMS by placing a pin on a map (searchable by address), not typed |
| `longitude` | numeric(9,6), nullable | |
| `auto_translated` | jsonb, nullable | R700: which texts are machine translations, per the Localized content convention |
| `position` | smallint | display order on the public site |
| `is_active` | boolean, default true | R190: deactivated, never deleted, once it has history |
| `created_at` | timestamptz | |

**Locations are a bookable dimension, not decoration.** The location a customer picks filters
which professionals they can book (below), and is recorded on the `Appointment` so the
confirmation and the magic link can say where to turn up.

**Per-location business hours are deliberately absent.** A professional belongs to one location
and already carries their own `BusinessHours` rows, so hours are location-scoped by consequence.
The case this cannot express is one person working mornings at one branch and afternoons at
another; supporting it means making `Professional.location_id` a join table and scoping
`BusinessHours` to (professional, location). Deferred until a real tenant needs it.

### Professional
| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `location_id` | uuid, FK, nullable | R180: null = works at every location |
| `name` | text | |
| `name_i18n` | jsonb, nullable | non-default locales, per the convention above |
| `auto_translated` | jsonb, nullable | R700: which texts are machine translations, per the Localized content convention |
| `created_at` | timestamptz | |

`location_id` is nullable in the same sense `professional_id` is nullable on `BusinessHours` and
`TimeOff`: null means "applies everywhere" rather than "unknown". A tenant with no locations has
every professional at null, which is why adding locations does not disturb existing tenants.

### TenantUser
| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `professional_id` | uuid, FK, nullable | set only when `role = professional`; null for `owner` |
| `email` | text, unique per tenant, indexed | login identifier, stored trimmed and in lowercase. Not unique across tenants: one person can have a login at several businesses (R710) |
| `password_hash` | text | email+password login |
| `role` | text | `owner` \| `professional` — exactly one `owner` row per `tenant_id` (partial unique constraint) |
| `is_active` | boolean, default true | manually toggled by the owner; not auto-linked to `Professional` deactivation. Turning it off ends the user's sessions (R320) |
| `session_version` | int, default 0 | R320: carried in every JWT; bumping it (password change/reset, deactivation) invalidates all of the user's tokens at once |
| `password_reset_token_hash` | text, unique, nullable | R310: sha256 of the reset token; cleared when used |
| `password_reset_expires_at` | timestamptz, nullable | R310: issue + 30 min |
| `created_at` | timestamptz | |
| `last_login_at` | timestamptz, nullable | |

### Service
| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `name` | text | |
| `name_i18n` | jsonb, nullable | non-default locales, per the Localized content convention |
| `description` | text, nullable | optional long text, shown on the public site |
| `description_i18n` | jsonb, nullable | |
| `auto_translated` | jsonb, nullable | R700: which texts are machine translations, per the Localized content convention |
| `duration_minutes` | int | |
| `price` | numeric | current price; appointments snapshot this at booking time |
| `price_from` | boolean, default false | R520: `price` is a starting price ("from 15 ₾") |
| `category_id` | uuid, FK, nullable | R510: null = uncategorized; set null when the category is deleted |
| `position` | int, default 0 | R510: order within its category |
| `is_active` | boolean, default true | R60/R70: deactivated, never deleted, once it has history |
| `place` | text, default `business` | R630: `business`, `customer` (at the customer's address) or `either` |
| `home_visit_fee_applies` | boolean, default true | R630: the salon's home-visit fee is charged when this is booked at the customer's address |
| `created_at` | timestamptz | |

### ServiceCategory
R510: how a salon groups its price list.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `name` | text | |
| `name_i18n` | jsonb, nullable | non-default locales, per the Localized content convention |
| `auto_translated` | jsonb, nullable | R700: which texts are machine translations, per the Localized content convention |
| `position` | int, default 0 | order of the categories |
| `created_at` | timestamptz | |

### ServiceProfessional (join table)
| column | type | notes |
|---|---|---|
| `service_id` | uuid, FK | |
| `professional_id` | uuid, FK | |
| `tenant_id` | uuid, FK | denormalized for RLS simplicity |

Composite PK on (`service_id`, `professional_id`).

### BusinessHours
| column            | type               | notes                      |
| ----------------- | ------------------ | -------------------------- |
| `id`              | uuid, PK           |                            |
| `tenant_id`       | uuid, FK           |                            |
| `professional_id` | uuid, FK, nullable | null = applies tenant-wide |
| `day_of_week`     | smallint           | 0–6                        |
| `start_time`      | time               |                            |
| `end_time`        | time               |                            |
| `is_day_off`      | boolean, default false | R460: the professional doesn't work this weekday. Only on a professional's row (`professional_id` set); its times are stored as 00:00–00:00, so it carries no working window |

### TimeOff
| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `professional_id` | uuid, FK, nullable | null = whole business closed |
| `start_at` | timestamptz | |
| `end_at` | timestamptz | |
| `reason` | text, nullable | e.g. "vacation", "holiday" |

### Appointment
| column                    | type                   | notes                                                                                   |
| ------------------------- | ---------------------- | --------------------------------------------------------------------------------------- |
| `id`                      | uuid, PK               |                                                                                         |
| `tenant_id`               | uuid, FK               |                                                                                         |
| `professional_id`         | uuid, FK, nullable     | null = "any available" was chosen                                                       |
| `location_id`             | uuid, FK, nullable     | R150: the branch booked. null = the tenant has no locations. **Restrict** on delete — deleting a branch must not erase where past appointments happened, which is why locations deactivate instead (R190) |
| `user_name`               | text                   |                                                                                         |
| `phone_number`            | text                   |                                                                                         |
| `email`                   | text                   | legacy: no longer collected (R270); kept for history, written as an empty string |
| `start_at`                | timestamptz            |                                                                                         |
| `end_at`                  | timestamptz            | derived from `start_at` + the summed durations of its `AppointmentService` rows at booking time, stored for query simplicity |
| `price`                   | numeric                | sum of its `AppointmentService` prices, each snapshotted when that service was added    |
| `status`                  | text                   | `booked` \| `cancelled` \| `completed` \| `no_show`                                     |
| `visit_id`                | uuid, FK, nullable     | R200: the customer visit this segment belongs to. null = a staff-created booking (R70: no link) until its reminder goes out (R610), which gives it a visit and link. **Restrict** on delete |
| `reminder_sent_at`        | timestamptz, nullable  | R610: when its reminder went out (or was claimed for sending); cleared when it moves |
| `confirmed_at`            | timestamptz, nullable  | R610: when the customer confirmed through their link; cleared when it moves |
| `anonymized_at`           | timestamptz, nullable  | R680: when the customer's details (`user_name`, `phone_number`, `phone_key`, `email` emptied; `notes` and the address columns cleared) were removed, two years after `start_at`. A partial index on `(tenant_id, start_at) WHERE anonymized_at IS NULL` serves the daily pass |
| `place`                   | text, default `business` | R630: `business` or `customer` (at the customer's address); every segment of a visit shares it |
| `customer_address`        | text, nullable         | R630: set exactly when `place = customer` (CHECK); ≤ 200 |
| `customer_address_details`| text, nullable         | R630: flat, entrance, floor; ≤ 100 |
| `customer_address_note`   | text, nullable         | R630: a note for the professional; ≤ 300 |
| `travel_minutes`          | smallint, default 0    | R630: the travel time kept free before and after it, snapshotted from the salon's setting |
| `home_visit_fee`          | numeric(10,2), default 0 | R630: the salon's fee when it applied to the visit, snapshotted on a home visit's first segment only; 0 elsewhere |
| `created_at`              | timestamptz            |                                                                                         |
| `updated_at`              | timestamptz            |                                                                                         |

### Visit
A customer booking from the public site (R200). It owns the magic link and groups the
appointments — one per professional segment — that the customer sees as one booking.
Contact details stay on each `Appointment` (identical across a visit's segments), so
the CMS reads an appointment exactly as before; the visit adds only what is per-booking.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `access_token_hash` | text, unique, nullable | null once cancelled |
| `access_token_expires_at` | timestamptz, nullable | end of the last segment + 24h |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

A visit's status is derived, not stored: cancelled when every segment is cancelled, otherwise
the status of its segments. Staff-created bookings have no visit — they never had a link (R70).

**Planning a visit.** Segments run in the customer's order. Each service needs a professional
who performs it (and works at the chosen location, R180), is inside their own hours, and is
free. Between one segment's end and the next one's start the gap is 0 to
`max_visit_gap_minutes`, smallest first; the same professional is preferred for consecutive
segments, so a one-person booking is still one appointment. Otherwise "any professional" goes to
the least-booked qualified professional that day, as a share of their working time (R450). A
visit never spans midnight.

### SlotHold
A customer's claim on the time they just picked, while they type their details and verify
their phone (R250). One row per segment of the planned visit; the segments of one hold share
a `hold_id`, which is what the browser keeps and sends back with the booking.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `hold_id` | uuid | groups one hold's segments. Random, and known only to the browser that took it — it lets that browser replace, release or book against its own hold |
| `professional_id` | uuid, FK | always set: public segments always have a professional (R240). Cascade on delete |
| `start_at` | timestamptz | |
| `end_at` | timestamptz | |
| `travel_minutes` | smallint, default 0 | R630: a held home visit keeps its travel time free too |
| `expires_at` | timestamptz | creation + 10 min. Rows past it are ignored everywhere, so nothing has to delete them on time; they are swept opportunistically when the next hold is taken |
| `created_at` | timestamptz | |

A live hold is busy time to availability, to visit planning and to the CMS conflict check,
except to the booking that presents its own `hold_id`. Booking converts the hold: its rows
are deleted in the same transaction that writes the visit.

Hold creation is limited per visitor (by IP, forwarded by the public site's server) and per
tenant (a cap on live holds), so nobody can freeze a calendar by clicking through times.
Hitting a limit just means no hold: the customer can still book, and the booking re-checks.

**Concurrency (R260).** Availability is computed, so a check-then-write could pass twice for
two requests arriving together. Each booking write takes a Postgres transaction-scoped
advisory lock on (tenant, local date) *before* it checks, then writes in the same transaction:
the second request waits for the first to commit, then sees its rows. A per-day lock rather
than a per-professional one, because "any available" plans can land on anyone; at salon
volumes a day's bookings queueing for a few milliseconds is invisible. Not a database
exclusion constraint, because R60 lets staff overlap appointments on purpose.

### AppointmentService (join table)
The services one appointment covers — one or more, per "User can choose one or more
services" in the requirements above. They run as a single contiguous block with one
professional, which is what lets `Appointment` keep a single `professional_id`,
`start_at` and `end_at`.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | surrogate rather than a composite PK, so allowing the same service twice later is a validation change rather than a migration |
| `tenant_id` | uuid, FK | denormalized for RLS simplicity |
| `appointment_id` | uuid, FK | cascade on delete |
| `service_id` | uuid, FK | **restrict** on delete — the database-level backstop behind the "service has history" 409 |
| `position` | smallint | order the services were chosen in; unique per appointment |
| `duration_minutes` | int | snapshot of `Service.duration_minutes` when this service was added |
| `price` | numeric | snapshot of `Service.price` when this service was added |
| `price_from` | boolean, default false | R520: snapshot of `Service.price_from` — the price was a starting price |

Note that `Appointment` therefore has no database-level guarantee of at least one
service — a join table can't express "≥1 row" without a deferred constraint
trigger. That invariant is the booking service's to keep.

### Subscription
One per tenant (R470/R480). Its status is derived from these facts (`billing/subscription-status.ts`), never stored.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK, unique | |
| `plan_id` | text, FK → `subscription_plan` | the plan of the current (or last) paid month |
| `next_plan_id` | text, nullable | a switch waiting for the next renewal |
| `trial_ends_at` | timestamptz | |
| `paid_through` | timestamptz, nullable | end of the last paid month, plus any free time the platform admin gave on top (R480); null = never paid |
| `cancel_at_period_end` | boolean, default false | the owner cancelled: no renewal at `paid_through` |
| `free` | boolean, default false | granted by the platform admin (R430): never charged, never paused |
| `rectoken` | text, nullable | Flitt's token for the saved card — useless without the platform's merchant key. Cleared, with `card_masked` and `card_brand`, when the owner removes the card or the salon lapses (R470) |
| `card_masked` | text, nullable | e.g. `444455XXXXXX1111`, as Flitt returns it |
| `card_brand` | text, nullable | |
| `failed_attempts` | integer, default 0 | renewals failed since the last success |
| `retry_at` | timestamptz, nullable | earliest next renewal attempt; also a short lease while one is in flight |
| `created_at`, `updated_at` | timestamptz | |

### SubscriptionPlan
The plans (R470), edited by the platform admin (R550). Platform-wide: no `tenant_id`, no RLS — every salon reads the same rows, and nothing in them belongs to a salon.

| column | type | notes |
|---|---|---|
| `id` | text, PK | `early` / `early_pro` / `standard` / `pro` to start with; a plan added on the admin page gets one made from its English name (R550). Referenced by `subscription.plan_id`, `subscription.next_plan_id` and `subscription_payment.plan_id` (restrict on delete, so a used plan can't be deleted) |
| `name` | text | the plan's name in English, 1–60 characters (R550) |
| `name_i18n` | jsonb, nullable | Georgian and Russian names (`{"ka": …, "ru": …}`); a missing one shows `name` |
| `price` | numeric(10,2) | GEL per month, > 0 |
| `max_locations` | integer, nullable | active locations allowed (R540); null = no limit |
| `priority_support` | boolean | |
| `offered` | boolean | an owner can choose it now |
| `position` | integer | order on the subscription page |
| `updated_at` | timestamptz | |

### ContactRequest
A question or a request for help, from the marketing site's contact page (R580). Platform-wide: no `tenant_id`, no RLS — it belongs to no salon, and only the platform admin reads it.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `name` | text | the person, ≤ 100 |
| `business` | text, nullable | the business's name, ≤ 150; null = not given |
| `phone` | text, nullable | as typed, ≤ 40; null = not given |
| `email` | text, nullable | ≤ 200 |
| `message` | text, nullable | ≤ 2000 |
| `locale` | text | the page's language: `ka` / `en` / `ru` |
| `created_at` | timestamptz | |
| `handled_at` | timestamptz, nullable | set when staff mark it handled |
| `terms_version` | text, nullable | R690: the Terms of Service and DPA version (`YYYY-MM-DD`, CHECK) accepted by sending the form, while the form asked for it; null = it didn't |

### InvoiceArchive
An erased business's invoices (R660), kept after everything else of it is gone. Platform-wide: no `tenant_id` (the business no longer exists), no RLS — only the platform reads it. A copy of `subscription_payment`'s rows plus who they were for; no customer data.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | the invoice's own id |
| `former_tenant_id` | uuid | no FK: the tenant is gone |
| `tenant_name`, `tenant_subdomain` | text | as they were when erased |
| `order_id` | text, unique | |
| `kind`, `plan_id`, `status`, `flitt_payment_id`, `card_masked`, `failure_reason` | text | as on `subscription_payment` |
| `amount`, `extra_texts_amount` | numeric(10,2) | |
| `period_start`, `period_end`, `created_at`, `settled_at` | timestamptz | as on `subscription_payment` |
| `archived_at` | timestamptz | when the business was erased |

### AdminMfa
The platform admin's second factor (R670). One row per admin email (`ADMIN_EMAIL`, R430); platform-wide, no RLS. Deleting the row resets two-step sign-in.

| column | type | notes |
|---|---|---|
| `email_hash` | text, PK | sha256 of the lower-cased admin email |
| `secret_encrypted` | text | the authenticator secret, AES-256-GCM with a key derived from `JWT_SECRET` |
| `recovery_code_hashes` | text[] | sha256 of each unused recovery code |
| `last_used_step` | bigint | the last 30-second step a code was accepted for: a code works once |
| `enrolled_at`, `updated_at` | timestamptz | |

### SmsMessage
One row per text the SMS provider accepted (R500) — the usage count, nothing more: no phone number, no text.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `kind` | text | `otp` (booking code), `manage_link` or `reminder` (R610) |
| `parts` | integer | SMS parts billed |
| `sent_at` | timestamptz | |

### PushSubscription
One device a CMS user switched notifications on for (R620): what the browser's push service needs to reach it. Deleted when the user switches it off or signs out there, or when the push service reports it gone.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `tenant_user_id` | uuid, FK → TenantUser | cascade on delete |
| `endpoint` | text, unique | the push service URL for this device |
| `p256dh`, `auth` | text | the device's keys; payloads are encrypted to them |
| `locale` | text | `en` / `ka` / `ru`: the language notifications are written in |
| `session_version` | int | the user's `session_version` when it was switched on; a bump since (R320) means it is skipped and deleted |
| `user_agent` | text, nullable | which device, for support |
| `created_at` | timestamptz | |
| `last_success_at` | timestamptz, nullable | last push the service accepted |

### SubscriptionPayment
Every payment attempt (R470) — the invoices.

| column | type | notes |
|---|---|---|
| `id` | uuid, PK | |
| `tenant_id` | uuid, FK | |
| `order_id` | text, unique | sent to Flitt; `<tenant id>.<kind>.<suffix>`, so a callback names its tenant |
| `kind` | text | `signup` (paid on Flitt's page), `renewal` (saved card), `card` (verification, refunded) |
| `plan_id` | text, nullable | the plan paid for; null for `card` |
| `amount` | numeric(10,2) | GEL |
| `period_start`, `period_end` | timestamptz, nullable | the month paid for; null for `card` |
| `status` | text | `pending`, `approved`, `declined`, `expired` |
| `flitt_payment_id` | text, nullable | |
| `card_masked` | text, nullable | |
| `failure_reason` | text, nullable | Flitt's response description on a decline |
| `extra_texts` | integer, default 0 | historical (R500's former allowance): texts beyond it in the month before `period_start`, charged with that renewal. No longer written |
| `extra_texts_amount` | numeric(10,2), default 0 | their price (0.07 GEL each), included in `amount` |
| `extra_texts_from` | timestamptz, nullable | start of the month they were counted in (it ends at `period_start`) |
| `created_at`, `settled_at` | timestamptz | |

## ER Diagram

```mermaid
erDiagram
    TENANT ||--o{ LOCATION : has
    TENANT ||--o{ PROFESSIONAL : has
    TENANT ||--o{ TENANT_USER : has
    TENANT ||--o{ SERVICE : has
    TENANT ||--o{ BUSINESS_HOURS : has
    TENANT ||--o{ TIME_OFF : has
    TENANT ||--o{ APPOINTMENT : has
    TENANT ||--o{ APPOINTMENT_SERVICE : has
    TENANT ||--o{ VISIT : has
    VISIT ||--o{ APPOINTMENT : "segments (R200)"
    TENANT ||--o{ SLOT_HOLD : has
    TENANT_USER ||--o{ PUSH_SUBSCRIPTION : "notified on (R620)"

    LOCATION ||--o{ PROFESSIONAL : "based at (optional)"
    LOCATION ||--o{ APPOINTMENT : "booked at (optional)"

    PROFESSIONAL ||--o| TENANT_USER : "logs in as (optional)"
    PROFESSIONAL ||--o{ SERVICE_PROFESSIONAL : performs
    PROFESSIONAL ||--o{ BUSINESS_HOURS : "scoped to (optional)"
    PROFESSIONAL ||--o{ TIME_OFF : "scoped to (optional)"
    PROFESSIONAL ||--o{ APPOINTMENT : "booked with (optional)"
    PROFESSIONAL ||--o{ SLOT_HOLD : "held for (R250)"

    SERVICE ||--o{ SERVICE_PROFESSIONAL : "offered by"
    SERVICE ||--o{ APPOINTMENT_SERVICE : "booked as"
    APPOINTMENT ||--o{ APPOINTMENT_SERVICE : covers

    TENANT {
        uuid id PK
        text name
        text timezone
        text subdomain
        text custom_domain
        timestamptz domain_verified_at
        jsonb config_json
        smallint max_visit_gap_minutes
        timestamptz created_at
    }

    VISIT {
        uuid id PK
        uuid tenant_id FK
        text access_token_hash
        timestamptz access_token_expires_at
        timestamptz created_at
        timestamptz updated_at
    }

    SLOT_HOLD {
        uuid id PK
        uuid tenant_id FK
        uuid hold_id
        uuid professional_id FK
        timestamptz start_at
        timestamptz end_at
        timestamptz expires_at
        timestamptz created_at
    }

    LOCATION {
        uuid id PK
        uuid tenant_id FK
        text name
        jsonb name_i18n
        text address_line
        jsonb address_line_i18n
        jsonb auto_translated
        text city
        text phone
        numeric latitude
        numeric longitude
        smallint position
        boolean is_active
        timestamptz created_at
    }

    PROFESSIONAL {
        uuid id PK
        uuid tenant_id FK
        uuid location_id FK
        text name
        jsonb name_i18n
        jsonb auto_translated
        timestamptz created_at
    }

    TENANT_USER {
        uuid id PK
        uuid tenant_id FK
        uuid professional_id FK
        text email
        text password_hash
        text role
        boolean is_active
        timestamptz created_at
        timestamptz last_login_at
    }

    SERVICE {
        uuid id PK
        uuid tenant_id FK
        text name
        jsonb name_i18n
        text description
        jsonb description_i18n
        jsonb auto_translated
        int duration_minutes
        numeric price
        boolean is_active
        timestamptz created_at
    }

    SERVICE_PROFESSIONAL {
        uuid service_id FK
        uuid professional_id FK
        uuid tenant_id FK
    }

    BUSINESS_HOURS {
        uuid id PK
        uuid tenant_id FK
        uuid professional_id FK
        smallint day_of_week
        time start_time
        time end_time
    }

    TIME_OFF {
        uuid id PK
        uuid tenant_id FK
        uuid professional_id FK
        timestamptz start_at
        timestamptz end_at
        text reason
    }

    APPOINTMENT {
        uuid id PK
        uuid tenant_id FK
        uuid professional_id FK
        uuid location_id FK
        text user_name
        text phone_number
        text email
        timestamptz start_at
        timestamptz end_at
        numeric price
        text status
        uuid visit_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    APPOINTMENT_SERVICE {
        uuid id PK
        uuid tenant_id FK
        uuid appointment_id FK
        uuid service_id FK
        smallint position
        int duration_minutes
        numeric price
    }
```

Notes: `PROFESSIONAL ||--o| TENANT_USER` is optional in both directions — a `Professional` may have no login, and a `TENANT_USER` with role `owner` has no `professional_id`. Nullable `professional_id` on `BUSINESS_HOURS`, `TIME_OFF`, and `APPOINTMENT` means "applies tenant-wide" / "any available," per the notes in the tables above. Nullable `location_id` reads the same way: on `PROFESSIONAL` it means "works at every location" (R180), and on `APPOINTMENT` it means the tenant has no locations to pick from.

## Read/Write Pattern

- **Client-side app**: read-heavy, ~10:1. Reads: services, professionals, computed availability, tenant config. Writes: create appointment, reschedule/cancel via magic link.
- **Tenant-side app (CMS)**: read-heavy, ~5:1. Reads: services, professionals, hours, time-off, appointments, config. Writes: edit services/professionals/hours/config, create/edit/cancel appointments, create/remove time-off blocks.

## Capacity Estimates

Assumptions (order-of-magnitude, adjust once real pilot data exists): 5 professionals/tenant, 15 services/tenant, 25 booked appointments/tenant/day, 10:1 read:write ratio on the public site (established above), traffic concentrated in a ~12h operating window with peak load ~5x the daily average, ~15–20% of tenants adopt a custom domain, 3-year appointment retention for history/reporting.

| metric | 500 tenants | 10,000 tenants | 100,000 tenants |
|---|---|---|---|
| Professionals | 2,500 | 50,000 | 500,000 |
| Services | 7,500 | 150,000 | 1,500,000 |
| Appointments/day | 12,500 | 250,000 | 2,500,000 |
| Appointment rows after 3 years | ~14M | ~275M | ~2.75B |
| Public-site reads/day | ~125K | ~2.5M | ~25M |
| Avg req/s (12h window) | ~3 | ~58 | ~580 |
| Peak req/s (~5x avg) | ~15 | ~290 | ~2,900 |
| Custom domains (~15–20%) | ~75–100 | ~1,500–2,000 | ~15,000–20,000 |

**500 tenants** — everything from earlier answers holds as-is: one Postgres primary, one Redis instance, a couple of app-server replicas for uptime rather than load. 14M appointment rows over 3 years is trivial with a `(tenant_id, start_at)` index — no partitioning, no read replica, no connection pooler needed yet. Custom domains (under ~100) are cheap to onboard by hand via your host's dashboard, consistent with the "onboard pilot tenants manually" approach in your project scope.

**10,000 tenants** — this is where a few things stop being optional. Peak ~290 req/s means the public site needs to actually scale horizontally (multiple app instances behind a load balancer), and at that point Postgres' default connection limits get exceeded by pooled connections from every app replica — add PgBouncer (transaction-pooling mode) in front of Postgres. A read replica becomes worth it to keep CMS/reporting reads off the primary that's serving latency-sensitive public traffic. 275M appointment rows is still fine on one well-indexed table, but start planning partitioning (by month) before it becomes urgent. Custom domains in the 1,500–2,000 range outgrow manual dashboard onboarding — this is the point to build (or buy, via Cloudflare for SaaS / Vercel Domains API) automated verification + certificate issuance, since hand-verifying DNS TXT records one tenant at a time doesn't scale past a few hundred.

**100,000 tenants** — raw data volume, not the multi-tenancy model, becomes the constraint. ~2.75B appointment rows in a single unpartitioned table will fight you on vacuum, index bloat, and query planning — partition by month (and likely sub-partition by `tenant_id` hash) so RLS filtering and partition pruning work together instead of against each other. At ~2,900 req/s peak you need a real caching layer for availability computation (not just domain resolution) and a Redis deployment that's itself highly available — a Redis outage here takes tenant resolution down for 100K businesses at once, not one. Depending on write concentration, a single Postgres primary may still hold if well-tuned, but this is the scale at which sharding tenants across multiple Postgres clusters (routed by `tenant_id`) starts being a legitimate conversation rather than premature optimization. 15,000–20,000 custom domains needs the automated domain lifecycle from the 10K stage to also handle renewal monitoring and cleanup for churned tenants, not just initial issuance.

The shared-tables-plus-RLS decision itself doesn't need revisiting at any of these scales — what changes is the amount of *operational* scaffolding (pooling, replicas, partitioning, sharding) layered on top of it as row counts and QPS grow.

## Still Open

**Resolved:** this document required "User can choose one or more services" while its
own data model gave `Appointment` a single `service_id`. The `AppointmentService` join
table above settles it in favour of the requirement. Availability already worked this
way — it has always taken a list of service ids and summed their durations — so only
persistence and the CMS contract changed.

Still open:

- ~~**Per-line professional.**~~ **Resolved by R200–R240:** a booking that needs several
  professionals is a `Visit` of ordinary single-professional appointments rather than one
  appointment with per-line professionals. That keeps R20 meaning what it did (each
  professional owns their segment), lets conflicts and statuses stay per appointment, and
  reuses the single-professional availability check per segment.
- **Same service twice on one appointment.** Rejected with a 400 for now rather than
  modelled as a quantity; the surrogate PK means allowing it later is a validation
  change, not a migration.
- **One professional split across branches.** `Professional.location_id` is singular, so a
  stylist working mornings in Vake and afternoons in Saburtalo can't be modelled — today they
  are either at one branch or (with a null) at all of them, with one set of hours either way.
  The fix is a `ProfessionalLocation` join table plus a `location_id` on `BusinessHours`, which
  is additive: nothing about the singular column has to be unpicked first.
- **Locale-specific URLs.** Language is a cookie, not a path segment, so a tenant's Georgian and
  English content share one URL and search engines only ever see the default locale. Moving to
  `/ka/…` later is a routing change on the public site plus `hreflang` tags; nothing in the data
  model assumes either shape.
