import type { LegalMessages } from "./types";

// R690: the platform's legal pages in English. {brand}, {operator}, {idCode},
// {address} and {email} are filled in when the page is drawn; [[key]] links
// to another legal page. A draft for legal review: see the review doc.
export const en: LegalMessages = {
  updated: "Last updated: {date}",
  date: "30 December 2026",
  related: "Other legal documents",
  footerHeading: "Legal",
  contactPrivacy: "The [[businessPrivacy]] explains how we handle them.",
  labels: {
    businessPrivacy: "Privacy Policy for Businesses",
    customerPrivacy: "End Customer Privacy Notice",
    dpa: "Data Processing Agreement",
    terms: "Terms of Service",
    cookies: "Cookie Policy",
  },
  operator: { name: "Besarioni Gadelia", address: "Lubliana Street 44, Tbilisi, Georgia" },
  documents: {
    businessPrivacy: {
      title: "Privacy Policy for Businesses",
      description: "How {brand} handles information about the businesses that use it, their staff and people who contact us.",
      intro: [
        "This policy explains how {brand} handles personal information about the businesses that use it, their staff, and people who contact us through this website. How a business's customers' information is handled is explained in the [[customerPrivacy]].",
      ],
      sections: [
        {
          heading: "Who we are",
          paragraphs: [
            "{brand} is run by {operator}, an individual entrepreneur registered in Georgia, identification code {idCode}, {address}. For anything about this policy or your information, write to {email}.",
          ],
        },
        {
          heading: "What we collect and why",
          table: {
            head: ["Information", "What we use it for", "Legal basis", "How long we keep it"],
            rows: [
              [
                "Your name and email and, if you give them, your business's name, a phone number and a message, from the contact form",
                "To reply to you and to set up your account",
                "Steps you asked for before a contract",
                "12 months after our last reply, unless you become a customer",
              ],
              [
                "Your business's name, your email, a password and, if you give it, a phone number, when you register",
                "To confirm your email with a code, to create your account and to help you with it",
                "Contract",
                "An unfinished registration: 30 minutes. Otherwise while the account exists, and 30 days after it is deleted",
              ],
              [
                "The business's name, address (subdomain), time zone, services, team, opening hours, branches, colours and texts",
                "To run the business's booking site and management app",
                "Contract",
                "While the account exists, and 30 days after it is deleted",
              ],
              [
                "Staff email addresses, roles (owner or professional), passwords and last sign-in",
                "To let staff sign in, and to limit what each of them can do",
                "Contract",
                "As above. Passwords are stored only as a one-way hash",
              ],
              [
                "The plan, payment history (amounts, dates, outcome), card brand and masked card number (e.g. 4444 55XX XXXX 1111), and a card token from Flitt",
                "To charge the subscription and keep invoices",
                "Contract; legal obligation for invoices",
                "Card token: until the card is removed, the account is deleted or the subscription lapses. Invoices: through the sixth full year after the year they were issued",
              ],
              [
                "The number of SMS messages sent each month (no phone numbers or message text)",
                "To track the cost of the service",
                "Legitimate interest",
                "While the account exists",
              ],
              [
                "For staff who switch on alerts: their browser's push-notification address, browser name and language",
                "To alert staff to new, changed and cancelled bookings",
                "Consent (switching alerts on)",
                "Until alerts are switched off, the person signs out, or the account is deleted",
              ],
              [
                "IP address, browser type and the pages requested",
                "To keep the service secure: limiting repeated requests and investigating errors",
                "Legitimate interest",
                "Request counts: minutes to hours. Error reports: up to 90 days",
              ],
            ],
          },
          after: [
            "We never see full card numbers or security codes: cards are entered on Flitt's own payment page. We don't sell personal information or use it for advertising, and we use no analytics or tracking tools.",
          ],
        },
        {
          heading: "Who receives it",
          paragraphs: ["We use these providers to run the service. Each receives only what its job needs and may use it only for that job."],
          table: {
            head: ["Provider", "What it does", "Where"],
            rows: [
              ["Neon", "Database: stores account, booking and billing data", "European Union (Frankfurt, Germany)"],
              ["Render", "Runs the application", "European Union (Frankfurt, Germany)"],
              ["Vercel", "Serves the websites and the management app", "European Union (Frankfurt, Germany), through a worldwide network"],
              ["Cloudflare", "Protects the network in front of the application", "Worldwide network"],
              ["Upstash", "Short-lived counters and caches, and unfinished registrations for up to 30 minutes", "European Union (Frankfurt, Germany)"],
              ["Resend", "Sends account emails (registration codes, password resets, setup links)", "European Union (Ireland)"],
              ["Flitt", "Card payments", "As set out in Flitt's own privacy policy"],
              ["uBill", "Sends SMS messages to businesses' customers", "Georgia"],
              ["Sentry", "Error reports, with sign-in and booking links removed", "European Union"],
              ["Google, Apple, Mozilla", "Deliver push alerts to staff devices, encrypted so they can't read them", "United States"],
              ["OpenStreetMap", "Maps and address search, only when an owner places a branch on the map", "United Kingdom, through a worldwide network"],
              ["Google Cloud Translation", "Translates the texts you write about your business (services, categories, branches, site texts) into your site's other languages; never customers' data or staff names", "Worldwide network"],
            ],
          },
          after: ["We may also disclose information when the law requires it."],
        },
        {
          heading: "Transfers outside Georgia",
          paragraphs: [
            "Account, booking and billing data is stored in the European Union (Germany). Some of the providers above work from other countries, including the United States. Where a country is not recognised as protecting personal data adequately, we rely on the safeguards the law allows, such as data processing agreements with standard contractual clauses.",
          ],
        },
        {
          heading: "Deleting an account",
          paragraphs: [
            "The owner can delete the business account in the management app, or ask us to. From that moment the booking site goes offline, no one can sign in, nothing more is charged and the saved card is removed. For 30 days we can restore the account on request; after that everything is erased for good, except invoices, which we keep for the period above. Copies in our backups are overwritten within 30 days at most.",
          ],
        },
        {
          heading: "Your rights",
          paragraphs: [
            "You can ask us what information we hold about you, for a copy of it, to correct it, or to delete it. You can also object to how we use it or ask us to limit it, ask to receive it in a portable form, and withdraw consent where you gave it. Write to {email}. We answer within the time the law sets.",
            "If you think your information has been mishandled, you can complain to the Personal Data Protection Service of Georgia.",
          ],
        },
        {
          heading: "Security",
          paragraphs: [
            "All connections use HTTPS. Passwords are stored only as one-way hashes. Each business's data is kept apart from every other business's inside the database itself, and professionals see only their own bookings. Our own administration requires a password and a code from an authenticator app.",
          ],
        },
        {
          heading: "Cookies",
          paragraphs: [
            "We use only the cookies the service needs to work, such as the one that keeps you signed in to the management app, and no advertising or tracking cookies. See the [[cookies]].",
          ],
        },
        {
          heading: "Your customers' information",
          paragraphs: [
            "When customers book with your business, your business decides how their information is used and {brand} handles it only on your behalf, under the [[dpa]]. Your booking site shows customers the [[customerPrivacy]]. Customers' details are removed from bookings two years after the booking's date.",
          ],
        },
        {
          heading: "Changes",
          paragraphs: [
            "When this policy changes, we publish the new version here with its date, and we tell business owners about significant changes by email.",
          ],
        },
      ],
    },

    customerPrivacy: {
      title: "End Customer Privacy Notice",
      description: "How your information is handled when you book with a business through {brand}.",
      intro: [
        "This notice explains how your personal information is handled when you book online with a business that uses {brand}: on its booking site, or through the booking form on its own website. Each booking site shows this notice with the business's name.",
      ],
      sections: [
        {
          heading: "Who is responsible",
          paragraphs: [
            "The business you book with is responsible for your information and decides how it is used. Its name and contact details are on its booking site.",
            "{brand} provides the booking site to the business and handles your information only on the business's behalf, never for its own purposes. {brand} is run by {operator}, an individual entrepreneur in Georgia, {address}, {email}.",
          ],
        },
        {
          heading: "What is collected",
          table: {
            head: ["Information", "Why"],
            rows: [
              [
                "Your name and phone number",
                "To make the booking in your name. Your number is confirmed with a one-time code sent by SMS, so only you can book and manage bookings under it",
              ],
              ["For a visit at your address (where the business offers one): the address and any note for the specialist", "Only to get to you"],
              [
                "The booking: services, specialist, branch, date and time, price, and whether you came, missed it or cancelled",
                "To provide the service and keep the business's records",
              ],
              ["Notes the business's staff add to your booking", "So staff can prepare for your visit"],
              [
                "Whether the business has stopped your number from booking online, and its reason",
                "To prevent repeated no-shows or misuse. You can still book by contacting the business",
              ],
              ["Your IP address", "To block abuse, such as automated booking attempts"],
            ],
          },
          after: [
            "Your email address isn't asked for. The booking sites use no advertising or tracking cookies and no analytics. Your language comes from the page address, and your progress through a booking is kept in your browser only until you close the tab, so it isn't lost if you switch language.",
          ],
        },
        {
          heading: "How it is used",
          bullets: [
            "To make, change and cancel your booking, and to send you by SMS the one-time code, your private booking link and a reminder before your visit. This is needed to provide the booking you asked for.",
            "To tell the business's staff about your booking. They get an alert on their phone or computer with your first name, the services and the time, never your phone number or address.",
            "To show the business's staff whether your recent visits there were attended or missed, so they can confirm a booking with you. This is worked out only from your past bookings with that business and is never shared with any other business.",
            "To keep the service secure and working, for example by limiting repeated requests and investigating errors. This is in the business's and your legitimate interest.",
          ],
          after: [
            "Your information is never sold and never used for advertising. Each business sees only its own customers: no other business using {brand} can see your bookings, notes or record.",
          ],
        },
        {
          heading: "Who sees it",
          bullets: [
            "The business and its staff. A specialist sees only their own bookings.",
            "{brand} and the providers it uses to run the site, each only as its job needs: hosting and database (Render, Vercel and Neon, with data stored in the European Union, in Germany), network protection (Cloudflare), SMS delivery (uBill, Georgia), error reports with links removed (Sentry, European Union), and the push services that deliver encrypted alerts to staff devices (Google, Apple, Mozilla, United States).",
            "Authorities, when the law requires it.",
          ],
        },
        {
          heading: "How long it is kept",
          bullets: [
            "Two years after a booking's date, your name, phone number, address and notes are removed from it. What remains (the date, the services and the price) can no longer identify you.",
            "If the business closes its account, all of its booking details are erased 30 days later.",
            "Security data such as request counts is kept only for minutes to hours.",
          ],
        },
        {
          heading: "Your rights",
          paragraphs: [
            "You can ask the business what information it holds about you, for a copy, to correct it or to delete it, and you can object to how it is used. Contact the business using the details on its booking site. You can also write to {email}: we will pass your request to the business and help it answer.",
            "If you think your information has been mishandled, you can complain to the Personal Data Protection Service of Georgia.",
          ],
        },
        {
          heading: "Your booking link",
          paragraphs: ["Your booking comes with a private link for changing or cancelling it. Anyone who has the link can do that, so don't share it."],
        },
        {
          heading: "Changes",
          paragraphs: ["If this notice changes, the new version is published here and on the booking sites, with its date."],
        },
      ],
    },

    dpa: {
      title: "Data Processing Agreement",
      description: "How {brand} processes the personal data of a business's customers and staff on the business's behalf.",
      intro: [
        "This agreement forms part of the [[terms]] between {brand} ({operator}, individual entrepreneur, identification code {idCode}, {address}) and each business that uses {brand}. A business accepts it together with the Terms of Service.",
        "Under this agreement the business is the controller of the personal data described below, and {brand} processes it only on the business's behalf.",
      ],
      sections: [
        {
          heading: "1. What is processed",
          table: {
            rows: [
              ["Subject matter", "Running the business's booking site and management app, sending SMS messages to its customers and alerts to its staff"],
              ["Duration", "While the business uses {brand}, then 30 days after its account is deleted (and up to 30 more days in backups)"],
              ["Nature", "Collecting, storing, organising, displaying, sending, anonymizing and deleting"],
              ["Purpose", "Providing the service described in the Terms of Service, and nothing else"],
              ["People concerned", "The business's customers and staff"],
              [
                "Kinds of data",
                "Names, phone numbers, home-visit addresses and notes, booking details (services, specialist, branch, date and time, price, attendance), notes by staff, blocked numbers and their reasons, staff email addresses and roles, IP addresses",
              ],
              [
                "Special categories",
                "None are needed. The business must not enter health or other special category data in notes or other free-text fields",
              ],
            ],
          },
        },
        {
          heading: "2. {brand}'s obligations",
          bullets: [
            "Process the data only on the business's documented instructions: these Terms and the business's own settings and actions in the service. If an instruction appears to break the law, {brand} tells the business.",
            "Make sure that anyone who can access the data is bound to keep it confidential.",
            "Protect the data with the security measures in section 5.",
            "Help the business answer requests from the people concerned, and help with its security, breach notification and impact assessments, as far as {brand} reasonably can.",
            "Tell the business without undue delay, and within 48 hours of becoming aware of it, about a personal data breach affecting its data, with what is known about it.",
            "At the end of the service, delete the data as set out in section 7.",
            "Give the business the information it needs to show that this agreement is kept, in answer to a written request no more than once a year (or after a breach).",
          ],
        },
        {
          heading: "3. Sub-processors",
          paragraphs: [
            "The business authorises {brand} to use the providers listed in the [[businessPrivacy]] (Neon, Render, Vercel, Cloudflare, Upstash, Resend, Flitt, uBill, Sentry, and Google, Apple and Mozilla for push alerts). {brand} binds each to data protection obligations no weaker than these.",
            "{brand} tells business owners by email at least 14 days before adding or replacing a provider that handles the business's customers' data. The business may object within that time; if the objection can't be resolved, the business may end the service and get back any fees paid for time not yet used.",
          ],
        },
        {
          heading: "4. Where the data is",
          paragraphs: [
            "The data is stored in the European Union (Germany). Where a provider handles it in a country that is not recognised as protecting personal data adequately, {brand} relies on the safeguards the law allows, such as standard contractual clauses.",
          ],
        },
        {
          heading: "5. Security measures",
          bullets: [
            "HTTPS for every connection; strict, httpOnly sign-in cookies.",
            "Passwords stored only as one-way hashes; sign-in attempts limited.",
            "Each business's data kept apart from every other business's inside the database (row-level security).",
            "Roles: professionals see only their own bookings and no money figures; only owners manage billing and the account.",
            "{brand}'s own administration protected by a password and a code from an authenticator app.",
            "Encrypted storage and backups at the database provider.",
            "Error reports stripped of sign-in and booking links; no card data ever stored.",
          ],
        },
        {
          heading: "6. Requests from the people concerned",
          paragraphs: [
            "The business answers requests from its customers and staff. In the management app it can see a customer's bookings, cancel them and block a number. To have a customer's data deleted, the business writes to {email}, and {brand} deletes it within 30 days. A request that reaches {brand} directly is passed to the business.",
          ],
        },
        {
          heading: "7. Retention and deletion",
          bullets: [
            "Customers' names, phone numbers, addresses and notes are removed from bookings two years after the booking's date.",
            "When the business deletes its account, all of its data is erased 30 days later; copies in backups are overwritten within 30 more days at most.",
            "{brand} keeps its own invoices to the business, which hold no customer data, for the period the law requires.",
          ],
        },
        {
          heading: "8. The business's obligations",
          bullets: [
            "Have a lawful basis for the data it collects and the instructions it gives.",
            "Keep its customers informed: its booking site shows them the [[customerPrivacy]].",
            "Not enter special category data in free-text fields, and keep the data accurate.",
            "Control who on its staff has access, and remove access when someone leaves.",
          ],
        },
        {
          heading: "9. Liability, precedence and law",
          paragraphs: [
            "The limits of liability in the Terms of Service apply to this agreement. Where this agreement and the Terms of Service differ on personal data, this agreement prevails. It is governed by the law of Georgia.",
          ],
        },
      ],
    },

    terms: {
      title: "Terms of Service",
      description: "The terms on which businesses use {brand}.",
      intro: [
        "These terms are an agreement between {brand} ({operator}, individual entrepreneur, identification code {idCode}, {address}) and the business that uses it. The business accepts them when its account is set up or when it first uses the service. The person accepting confirms they may act for the business.",
        "{brand} is for businesses, not for consumers.",
      ],
      sections: [
        {
          heading: "1. The service",
          paragraphs: [
            "{brand} gives a business an online booking site, a management app for its bookings, team, services and hours, SMS messages to its customers (one-time codes, booking links and reminders) and booking alerts to its staff, as described on this website. Customers pay the business directly: {brand} collects no payments from them.",
            "We improve the service over time. We won't remove a main feature without telling business owners at least 30 days before.",
          ],
        },
        {
          heading: "2. Accounts",
          paragraphs: [
            "A business registers on our website, or we set up the account after it contacts us. Whoever registers confirms that they may act for the business and that the details they give are correct. The owner is responsible for the staff it invites, for keeping passwords secret and for what is done with its account. Tell us at once at {email} if you think someone else has used it.",
          ],
        },
        {
          heading: "3. Trial, plans and payment",
          bullets: [
            "A new business gets 14 days free. After that, the business chooses a plan, paid monthly in advance by card through Flitt.",
            "Prices are in Georgian lari, as shown on this website and in the management app. SMS messages are included in every plan.",
            "The card is saved and charged at each renewal. If a payment fails, it is retried daily for 7 days; after that, online booking pauses until the business pays.",
            "A change of plan takes effect at the next renewal. If we change a plan's price, we tell business owners at least 30 days before, and the new price applies from the first renewal after that.",
          ],
        },
        {
          heading: "4. Cancelling and refunds",
          bullets: [
            "The business can cancel its subscription at any time in the management app. It keeps access until the end of the month it paid for, and can undo the cancellation until then.",
            "Payments are not refunded for part of a month. Deleting the account doesn't refund the rest of the month; cancelling instead keeps access to its end.",
            "We refund in full a duplicate charge, a charge made after cancelling, and a charge caused by our error.",
            "If the booking site was unavailable because of us for more than 24 hours in total in a month, we refund that month in proportion, or add the same time free, if the business asks within 30 days.",
            "To ask for a refund, write to {email}. Refunds go back to the card that was charged.",
          ],
        },
        {
          heading: "5. The business's responsibilities",
          bullets: [
            "Use {brand} lawfully, and keep the information on its booking site (services, prices, hours, contact details) accurate.",
            "Provide its services to its customers, on its own terms, and deal with its customers' questions and complaints.",
            "Meet its obligations as the controller of its customers' personal data, under the [[dpa]], and not enter health or other special category data in notes.",
            "Not misuse the service: no attacks, no automated scraping, no reselling, nothing that overloads it or harms other businesses or their customers.",
          ],
        },
        {
          heading: "6. Data",
          paragraphs: [
            "The business's data remains its own. {brand} uses it only to provide the service, as set out in the [[dpa]], which forms part of these terms, and in the [[businessPrivacy]].",
          ],
        },
        {
          heading: "7. Intellectual property",
          paragraphs: [
            "The software, the {brand} name and everything we make for the service remain ours. While its subscription lasts, the business may use the service for its own business. The business's own content (its name, logo, texts and services) remains its own, and it lets us show that content on its booking site to provide the service.",
          ],
        },
        {
          heading: "8. Availability and support",
          paragraphs: [
            "We work to keep {brand} available and reliable, but we can't promise it will never be interrupted, for example during maintenance or because of problems at our providers or with SMS delivery. Support is by email at {email}; plans that include priority support are answered first.",
          ],
        },
        {
          heading: "9. Suspension and ending",
          paragraphs: [
            "The business can delete its account at any time in the management app. We may suspend or end the service if payment is not made after the grace period, for a serious or repeated breach of these terms, or for unlawful use, telling the business first where we can.",
            "When the account is deleted or the service ends, the booking site goes offline at once and all of the business's data is erased 30 days later, except our invoices.",
          ],
        },
        {
          heading: "10. Liability",
          paragraphs: [
            "The service is provided as it is. We are not liable for indirect losses, lost profit, or bookings missed because of interruptions or failed SMS delivery that we could not reasonably prevent. Our total liability to a business is limited to what it paid us in the 12 months before the claim. Nothing in these terms limits liability that the law does not allow to be limited, such as for intent or gross negligence.",
          ],
        },
        {
          heading: "11. Changes to these terms",
          paragraphs: [
            "We tell business owners by email at least 30 days before a significant change takes effect. A business that doesn't accept the change can cancel before then; continuing to use the service after that date means accepting it.",
          ],
        },
        {
          heading: "12. Law and disputes",
          paragraphs: [
            "These terms are governed by the law of Georgia. If something goes wrong, write to us first at {email}, and we will try to settle it. Disputes that can't be settled go to the courts of Tbilisi.",
          ],
        },
      ],
    },

    cookies: {
      title: "Cookie Policy",
      description: "The cookies {brand} uses: only the ones the service needs to work.",
      intro: [
        "{brand} uses only the cookies that the service needs to work. We use no advertising, analytics or tracking cookies, so we don't ask for cookie consent.",
      ],
      sections: [
        {
          heading: "What we use",
          table: {
            head: ["Where", "Name", "What it does", "How long it lasts"],
            rows: [
              ["This website", "None", "This website sets no cookies", ""],
              [
                "The management app",
                "booking_session",
                "Keeps you signed in. Your browser sends it only to our server, and the page itself can't read it",
                "Until 7 days without use, and at most 90 days after signing in",
              ],
              [
                "Booking sites",
                "None",
                "Your language comes from the page address. Your progress through a booking is kept in the browser tab's storage until you close the tab",
                "",
              ],
              ["Our administration (our staff only)", "booking_admin, booking_admin_mfa", "Signs our staff in, in two steps", "2 hours; 10 minutes"],
            ],
          },
          after: [
            "The management app also remembers your language and light or dark theme in your browser's storage, and, if you install it as an app, keeps its own files on your device so it opens quickly. Cloudflare, which protects our servers, may set a short-lived security cookie to tell people from automated traffic.",
          ],
        },
        {
          heading: "Your choices",
          paragraphs: [
            "You can block or delete cookies in your browser's settings. If you block the sign-in cookie, you can't sign in to the management app.",
          ],
        },
        {
          heading: "More information",
          paragraphs: ["How we handle personal information is explained in the [[businessPrivacy]] and the [[customerPrivacy]]. Questions: {email}."],
        },
        {
          heading: "Changes",
          paragraphs: ["If we start using other cookies, we update this page first, and ask for consent where the law requires it."],
        },
      ],
    },
  },
};
