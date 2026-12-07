import type { Locale } from "./locales";

// R340: the privacy policy and terms every tenant's site publishes. The privacy
// policy says what the platform's End Customer Privacy Notice says (R690,
// apps/marketing/src/i18n/legal), with the business's name filled in. Template
// text with {salon} filled in per tenant — a starting point that a lawyer
// should review before launch, not legal advice. Georgian law applies (the
// Law on Personal Data Protection; the Personal Data Protection Service is the
// supervisory authority), and EU rules where EU residents book.

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalText {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}

const UPDATED = { en: "December 2026", ka: "2026 წლის დეკემბერი", ru: "декабрь 2026 г." };

export const LEGAL: Record<Locale, { privacy: LegalText; terms: LegalText }> = {
  en: {
    privacy: {
      title: "Privacy policy",
      updated: UPDATED.en,
      intro:
        "This policy explains how {salon} uses the personal information you give when you book online. The booking site is provided to {salon} by Book-it (book-it.ge), which handles your information only on {salon}'s behalf.",
      sections: [
        {
          heading: "Who is responsible",
          paragraphs: [
            "{salon} is responsible for your information and decides how it is used. Its contact details are on this site.",
            "The booking site is provided by Book-it, run by Besarioni Gadelia, an individual entrepreneur in Georgia (identification code 01017049611, Lubliana Street 44, Tbilisi, Georgia, contact@book-it.ge). Book-it handles your information only on {salon}'s behalf and never for its own purposes.",
          ],
        },
        {
          heading: "What we collect",
          paragraphs: [
            "Your name and phone number, to make the booking in your name. Your number is confirmed with a one-time code sent by SMS, so only you can book and manage bookings under it.",
            "For a visit at your address (where {salon} offers one): the address and any note for the specialist, used only to get to you.",
            "The booking: services, specialist, branch, date and time, price, and whether you came, missed it or cancelled.",
            "Notes {salon}'s staff add to your booking, so they can prepare for your visit, and whether {salon} has stopped your number from booking online, with its reason. You can still book by contacting {salon}.",
            "Your IP address, to block abuse such as automated booking attempts. We don't ask for your email address, and the site uses no advertising or tracking cookies and no analytics. Your language comes from the page address; your progress through a booking stays in your browser until you close the tab.",
          ],
        },
        {
          heading: "How we use it",
          paragraphs: [
            "To make, change and cancel your booking, and to send you by SMS the one-time code, your private booking link and a reminder before your visit. This is needed to provide the booking you asked for.",
            "To tell {salon}'s staff about your booking: they get an alert on their phone or computer with your first name, the services and the time, never your phone number or address.",
            "To show {salon}'s staff whether your recent visits there were attended or missed, so they can confirm a booking with you. This is worked out only from your past bookings at {salon} and is never shared with any other business.",
            "To keep the service secure and working, for example by limiting repeated requests and investigating errors. This is in {salon}'s and your legitimate interest. Your information is never sold and never used for advertising.",
          ],
        },
        {
          heading: "Who sees it",
          paragraphs: [
            "{salon} and its staff; a specialist sees only their own bookings.",
            "Book-it and the providers it uses, each only as its job needs: hosting and database (Render, Vercel and Neon, with data stored in the European Union, in Germany), network protection (Cloudflare), SMS delivery (uBill, Georgia), error reports with links removed (Sentry, European Union), and the push services that deliver encrypted alerts to staff devices (Google, Apple, Mozilla, United States). Authorities, when the law requires it.",
          ],
        },
        {
          heading: "How long we keep it",
          paragraphs: [
            "Two years after a booking's date, your name, phone number, address and any notes are removed from it; what remains (the date, the services and the price) can no longer identify you.",
            "If {salon} closes its account, all of its booking details are erased 30 days later.",
            "Security data such as request counts is kept only for minutes to hours.",
          ],
        },
        {
          heading: "Your rights",
          paragraphs: [
            "You can ask {salon} what information it holds about you, for a copy, to correct it or to delete it, and you can object to how it is used. Contact {salon} using the details on this site, or write to contact@book-it.ge and we will pass your request on.",
            "If you think your information has been mishandled, you can complain to the Personal Data Protection Service of Georgia.",
          ],
        },
        {
          heading: "Changes",
          paragraphs: [
            "If this policy changes, the new version will be published on this page with its date.",
          ],
        },
      ],
    },
    terms: {
      title: "Terms of use",
      updated: UPDATED.en,
      intro:
        "These terms apply when you book with {salon} through this site. {salon} provides the services; this site is the tool for booking them.",
      sections: [
        {
          heading: "Booking",
          paragraphs: [
            "A booking is confirmed when you see the confirmation screen. Please use your real name and a phone number you can receive texts on — it's confirmed with a one-time code.",
            "Your booking comes with a private link. Anyone who has it can change or cancel the booking, so don't share it.",
          ],
        },
        {
          heading: "Changing or cancelling",
          paragraphs: [
            "You can change or cancel online through your booking link until the time {salon} allows, which your booking page shows. After that, please contact {salon} directly.",
            "{salon} may need to move or cancel a booking, for example if a specialist is unavailable; it will contact you if so.",
          ],
        },
        {
          heading: "Prices and payment",
          paragraphs: [
            "Prices are those shown when you book. Nothing is paid online — you pay {salon} directly. Any rules about late arrival or missed appointments are {salon}'s own.",
          ],
        },
        {
          heading: "Fair use",
          paragraphs: [
            "Please don't use the site in ways that harm it or other customers — for example automated booking, or holding times you don't intend to book. Requests may be limited or refused to keep the service available.",
          ],
        },
        {
          heading: "Responsibility",
          paragraphs: [
            "{salon} is responsible for the services it provides. The booking site is provided as it is; we work to keep it accurate and available, but can't guarantee it will always be. Nothing in these terms limits rights you have under the law.",
          ],
        },
        {
          heading: "Changes and law",
          paragraphs: [
            "These terms may be updated; the version on this page applies to bookings made after its date. Georgian law applies.",
          ],
        },
      ],
    },
  },
  ka: {
    privacy: {
      title: "კონფიდენციალურობის პოლიტიკა",
      updated: UPDATED.ka,
      intro:
        "ეს პოლიტიკა განმარტავს, როგორ იყენებს {salon} პერსონალურ ინფორმაციას, რომელსაც ონლაინ ჯავშნისას გვაწვდით. ჯავშნის საიტს {salon}-ს აწვდის Book-it (book-it.ge), რომელიც თქვენს ინფორმაციას მხოლოდ {salon}-ის სახელით ამუშავებს.",
      sections: [
        {
          heading: "ვინ არის პასუხისმგებელი",
          paragraphs: [
            "თქვენს ინფორმაციაზე პასუხისმგებელია {salon} და ის წყვეტს, როგორ გამოიყენება იგი. მისი საკონტაქტო მონაცემები ამ საიტზეა მითითებული.",
            "ჯავშნის საიტს აწვდის Book-it, რომელსაც მართავს ბესარიონ გადელია, ინდივიდუალური მეწარმე საქართველოში (საიდენტიფიკაციო კოდი 01017049611, ლუბლიანას ქუჩა 44, თბილისი, საქართველო, contact@book-it.ge). Book-it თქვენს ინფორმაციას მხოლოდ {salon}-ის სახელით ამუშავებს და არასდროს — საკუთარი მიზნებისთვის.",
          ],
        },
        {
          heading: "რას ვაგროვებთ",
          paragraphs: [
            "თქვენს სახელსა და ტელეფონის ნომერს, ჯავშნის თქვენს სახელზე გასაფორმებლად. ნომერი დასტურდება SMS-ით გამოგზავნილი ერთჯერადი კოდით, რათა ამ ნომრით დაჯავშნა და ჯავშნების მართვა მხოლოდ თქვენ შეგეძლოთ.",
            "თქვენს მისამართზე ვიზიტისას (თუ {salon} ამას სთავაზობს): მისამართს და სპეციალისტისთვის დატოვებულ შენიშვნას — მხოლოდ თქვენამდე მისასვლელად.",
            "ჯავშანს: სერვისებს, სპეციალისტს, ფილიალს, თარიღსა და დროს, ფასს და იმას, მოხვედით, გამოტოვეთ თუ გააუქმეთ.",
            "შენიშვნებს, რომლებსაც {salon}-ის თანამშრომლები თქვენს ჯავშანს ურთავენ, რომ ვიზიტისთვის მოემზადონ, და ინფორმაციას, შეზღუდა თუ არა {salon}-მა თქვენი ნომრით ონლაინ დაჯავშნა, მიზეზთან ერთად. დაჯავშნა მაინც შეგიძლიათ {salon}-თან უშუალოდ დაკავშირებით.",
            "თქვენს IP მისამართს, ბოროტად გამოყენების, მაგალითად ავტომატური დაჯავშნის მცდელობების, შესაჩერებლად. ელფოსტის მისამართს არ ვითხოვთ, საიტი კი არ იყენებს სარეკლამო ან სათვალთვალო ქუქი-ფაილებსა და ანალიტიკას. ენა გვერდის მისამართით განისაზღვრება; ჯავშნის პროცესი თქვენს ბრაუზერში ინახება ჩანართის დახურვამდე.",
          ],
        },
        {
          heading: "რისთვის ვიყენებთ",
          paragraphs: [
            "ჯავშნის გასაფორმებლად, შესაცვლელად და გასაუქმებლად, ასევე SMS-ით ერთჯერადი კოდის, თქვენი პირადი ჯავშნის ბმულისა და ვიზიტამდე შეხსენების გამოსაგზავნად. ეს საჭიროა თქვენ მიერ მოთხოვნილი ჯავშნის უზრუნველსაყოფად.",
            "{salon}-ის თანამშრომლებისთვის თქვენი ჯავშნის შესატყობინებლად: ისინი ტელეფონზე ან კომპიუტერზე იღებენ შეტყობინებას თქვენი სახელით, სერვისებითა და დროით — არასდროს თქვენი ტელეფონის ნომრით ან მისამართით.",
            "{salon}-ის თანამშრომლებისთვის იმის საჩვენებლად, ბოლოს მოხვედით თუ გამოტოვეთ ვიზიტები, რომ ჯავშანი თქვენთან დააზუსტონ. ეს გამოითვლება მხოლოდ {salon}-ში თქვენი წარსული ჯავშნებიდან და არასდროს გადაეცემა სხვა ბიზნესს.",
            "მომსახურების უსაფრთხოებისა და გამართული მუშაობისთვის, მაგალითად განმეორებითი მოთხოვნების შეზღუდვითა და შეცდომების გამოკვლევით. ეს {salon}-ისა და თქვენი კანონიერი ინტერესია. თქვენს ინფორმაციას არასდროს ვყიდით და არასდროს ვიყენებთ რეკლამისთვის.",
          ],
        },
        {
          heading: "ვინ ხედავს",
          paragraphs: [
            "{salon} და მისი თანამშრომლები; სპეციალისტი მხოლოდ საკუთარ ჯავშნებს ხედავს.",
            "Book-it და მომწოდებლები, რომლებსაც ის იყენებს, თითოეული მხოლოდ იმდენად, რამდენადაც მის ამოცანას სჭირდება: ჰოსტინგი და მონაცემთა ბაზა (Render, Vercel და Neon; მონაცემები ინახება ევროკავშირში, გერმანიაში), ქსელის დაცვა (Cloudflare), SMS-ის მიწოდება (uBill, საქართველო), შეცდომების ანგარიშები ბმულების გარეშე (Sentry, ევროკავშირი) და push-სერვისები, რომლებიც დაშიფრულ შეტყობინებებს აწვდიან თანამშრომლების მოწყობილობებს (Google, Apple, Mozilla, აშშ). სახელმწიფო ორგანოები, როცა ამას კანონი მოითხოვს.",
          ],
        },
        {
          heading: "რამდენ ხანს ვინახავთ",
          paragraphs: [
            "ჯავშნის თარიღიდან ორი წლის შემდეგ ჯავშნიდან იშლება თქვენი სახელი, ტელეფონის ნომერი, მისამართი და შენიშვნები; რაც რჩება (თარიღი, სერვისები და ფასი), თქვენს ვინაობას ვეღარ ავლენს.",
            "თუ {salon} თავის ანგარიშს დახურავს, მისი ყველა ჯავშნის დეტალი 30 დღის შემდეგ სამუდამოდ წაიშლება.",
            "უსაფრთხოების მონაცემები, როგორიცაა მოთხოვნების მთვლელები, ინახება მხოლოდ წუთებიდან საათებამდე.",
          ],
        },
        {
          heading: "თქვენი უფლებები",
          paragraphs: [
            "შეგიძლიათ {salon}-ს მოსთხოვოთ ინფორმაცია იმის შესახებ, თუ რა მონაცემებს ინახავს თქვენზე, მათი ასლი, შესწორება ან წაშლა, ასევე შეგიძლიათ გააპროტესტოთ მათი გამოყენება. დაუკავშირდით {salon}-ს ამ საიტზე მითითებული საკონტაქტო მონაცემებით ან მოგვწერეთ contact@book-it.ge-ზე და თქვენს მოთხოვნას გადავცემთ.",
            "თუ ფიქრობთ, რომ თქვენი ინფორმაცია არასათანადოდ მუშავდება, შეგიძლიათ მიმართოთ საქართველოს პერსონალურ მონაცემთა დაცვის სამსახურს.",
          ],
        },
        {
          heading: "ცვლილებები",
          paragraphs: [
            "თუ ეს პოლიტიკა შეიცვლება, ახალი ვერსია ამ გვერდზე თარიღთან ერთად გამოქვეყნდება.",
          ],
        },
      ],
    },
    terms: {
      title: "გამოყენების წესები",
      updated: UPDATED.ka,
      intro:
        "ეს წესები მოქმედებს, როცა ამ საიტით {salon}-ში ჯავშნით. მომსახურებას {salon} გაწევთ; ეს საიტი მისი დაჯავშნის საშუალებაა.",
      sections: [
        {
          heading: "დაჯავშნა",
          paragraphs: [
            "ჯავშანი დადასტურებულია, როცა დადასტურების გვერდს ხედავთ. გთხოვთ, მიუთითოთ ნამდვილი სახელი და ტელეფონის ნომერი, რომელზეც SMS-ს იღებთ — ის ერთჯერადი კოდით დასტურდება.",
            "ჯავშანს თან ახლავს პირადი ბმული. ვისაც ის აქვს, შეუძლია ჯავშნის შეცვლა ან გაუქმება, ამიტომ ნუ გაუზიარებთ სხვას.",
          ],
        },
        {
          heading: "შეცვლა ან გაუქმება",
          paragraphs: [
            "ჯავშნის ბმულით ონლაინ შეცვლა ან გაუქმება შეგიძლიათ იმ დრომდე, რასაც {salon} უშვებს — ეს თქვენი ჯავშნის გვერდზე ჩანს. ამის შემდეგ, გთხოვთ, პირდაპირ დაუკავშირდეთ {salon}-ს.",
            "შესაძლოა {salon}-ს ჯავშნის გადატანა ან გაუქმება დასჭირდეს, მაგალითად სპეციალისტის მიუწვდომლობის გამო; ასეთ შემთხვევაში დაგიკავშირდებათ.",
          ],
        },
        {
          heading: "ფასები და გადახდა",
          paragraphs: [
            "მოქმედებს დაჯავშნისას ნაჩვენები ფასები. ონლაინ არაფერი იხდება — {salon}-ს პირდაპირ უხდით. დაგვიანებისა და გაცდენილი ვიზიტის წესებს {salon} თავად ადგენს.",
          ],
        },
        {
          heading: "კეთილსინდისიერი გამოყენება",
          paragraphs: [
            "გთხოვთ, საიტი ისე არ გამოიყენოთ, რომ მას ან სხვა მომხმარებლებს ზიანი მიადგეს — მაგალითად ავტომატური დაჯავშნით ან ისეთი დროების დაკავებით, რომლის დაჯავშნასაც არ აპირებთ. სერვისის ხელმისაწვდომობისთვის მოთხოვნები შეიძლება შეიზღუდოს ან უარყოფილ იქნეს.",
          ],
        },
        {
          heading: "პასუხისმგებლობა",
          paragraphs: [
            "{salon} პასუხისმგებელია მის მიერ გაწეულ მომსახურებაზე. ჯავშნის საიტი მოწოდებულია ისე, როგორც არის; ვცდილობთ, იყოს ზუსტი და ხელმისაწვდომი, თუმცა ამის გარანტია ყოველთვის ვერ გვექნება. ეს წესები არ ზღუდავს კანონით მინიჭებულ თქვენს უფლებებს.",
          ],
        },
        {
          heading: "ცვლილებები და კანონი",
          paragraphs: [
            "ეს წესები შეიძლება განახლდეს; ამ გვერდზე არსებული ვერსია მოქმედებს მისი თარიღის შემდეგ გაკეთებულ ჯავშნებზე. მოქმედებს საქართველოს კანონმდებლობა.",
          ],
        },
      ],
    },
  },
  // R570. {salon} stays in the nominative in every sentence: a business's name
  // can't be declined, so it is never put where Russian would inflect it.
  ru: {
    privacy: {
      title: "Политика конфиденциальности",
      updated: UPDATED.ru,
      intro:
        "Эта политика объясняет, как {salon} использует персональную информацию, которую вы указываете при онлайн-записи. Сайт записи предоставляет {salon} сервис Book-it (book-it.ge), который обрабатывает вашу информацию только от имени {salon}.",
      sections: [
        {
          heading: "Кто отвечает",
          paragraphs: [
            "За вашу информацию отвечает {salon}: компания решает, как она используется. Контакты компании указаны на этом сайте.",
            "Сайт записи предоставляет сервис Book-it, которым управляет Бесарион Гаделия, индивидуальный предприниматель в Грузии (идентификационный код 01017049611, ул. Любляна, 44, Тбилиси, Грузия, contact@book-it.ge). Book-it обрабатывает вашу информацию только от имени {salon} и никогда — в собственных целях.",
          ],
        },
        {
          heading: "Что мы собираем",
          paragraphs: [
            "Ваше имя и номер телефона, чтобы оформить запись на ваше имя. Номер подтверждается одноразовым кодом в SMS, чтобы записываться и управлять записями на этот номер могли только вы.",
            "При визите по вашему адресу (если {salon} его предлагает): адрес и заметку для специалиста — только чтобы добраться до вас.",
            "Запись: услуги, специалист, филиал, дата и время, цена, а также пришли ли вы, пропустили ли визит или отменили его.",
            "Заметки, которые сотрудники {salon} добавляют к вашей записи, чтобы подготовиться к визиту, а также закрыта ли для вашего номера онлайн-запись в компании, и причину. Записаться можно, связавшись с {salon} напрямую.",
            "Ваш IP-адрес, чтобы останавливать злоупотребления, например автоматические попытки записи. Мы не запрашиваем ваш email, а сайт не использует рекламные или отслеживающие cookie и аналитику. Язык определяется адресом страницы; ход записи хранится в вашем браузере до закрытия вкладки.",
          ],
        },
        {
          heading: "Как мы её используем",
          paragraphs: [
            "Чтобы оформить, изменить и отменить запись, а также отправить вам по SMS одноразовый код, личную ссылку на запись и напоминание перед визитом. Это нужно, чтобы выполнить запрошенную вами запись.",
            "Чтобы сообщить сотрудникам {salon} о вашей записи: они получают уведомление на телефон или компьютер с вашим именем, услугами и временем — никогда с номером телефона или адресом.",
            "Чтобы показать сотрудникам {salon}, приходили ли вы на последние визиты или пропускали их, — так они могут уточнить запись у вас. Это рассчитывается только по вашим прошлым записям в {salon} и никогда не передаётся другим компаниям.",
            "Для безопасности и исправной работы сервиса, например ограничения повторных запросов и разбора ошибок. Это законный интерес {salon} и ваш. Ваша информация никогда не продаётся и не используется для рекламы.",
          ],
        },
        {
          heading: "Кто её видит",
          paragraphs: [
            "{salon} и сотрудники компании; специалист видит только свои записи.",
            "Book-it и поставщики, услугами которых он пользуется, — каждый только в той мере, в какой это нужно для его задачи: хостинг и база данных (Render, Vercel и Neon; данные хранятся в Европейском союзе, в Германии), защита сети (Cloudflare), доставка SMS (uBill, Грузия), отчёты об ошибках без ссылок (Sentry, Европейский союз) и push-сервисы, которые доставляют зашифрованные уведомления на устройства сотрудников (Google, Apple, Mozilla, США). Государственные органы, если этого требует закон.",
          ],
        },
        {
          heading: "Как долго мы их храним",
          paragraphs: [
            "Через два года после даты записи из неё удаляются ваше имя, номер телефона, адрес и заметки; то, что остаётся (дата, услуги и цена), уже не позволяет вас узнать.",
            "Если {salon} закроет свой аккаунт, все данные записей компании будут безвозвратно удалены через 30 дней.",
            "Данные безопасности, например счётчики запросов, хранятся только от минут до часов.",
          ],
        },
        {
          heading: "Ваши права",
          paragraphs: [
            "Вы можете узнать у {salon}, какую информацию о вас хранит компания, получить её копию, исправить или удалить её, а также возразить против её использования. Свяжитесь с {salon} по контактам на этом сайте или напишите на contact@book-it.ge, и мы передадим ваш запрос.",
            "Если вы считаете, что с вашей информацией обошлись ненадлежащим образом, вы можете подать жалобу в Службу защиты персональных данных Грузии.",
          ],
        },
        {
          heading: "Изменения",
          paragraphs: [
            "Если эта политика изменится, новая версия будет опубликована на этой странице с указанием даты.",
          ],
        },
      ],
    },
    terms: {
      title: "Условия использования",
      updated: UPDATED.ru,
      intro:
        "Эти условия действуют, когда вы записываетесь через этот сайт. Услуги оказывает {salon}; сайт — инструмент для записи на них.",
      sections: [
        {
          heading: "Запись",
          paragraphs: [
            "Запись подтверждена, когда вы видите экран подтверждения. Указывайте настоящее имя и номер телефона, на который приходят SMS, — он подтверждается одноразовым кодом.",
            "К записи прилагается личная ссылка. Любой, у кого она есть, может изменить или отменить запись, поэтому не передавайте её другим.",
          ],
        },
        {
          heading: "Перенос и отмена",
          paragraphs: [
            "Перенести или отменить запись онлайн по ссылке можно до срока, который установил {salon}; он указан на странице записи. После этого свяжитесь с нами напрямую.",
            "Иногда запись приходится перенести или отменить с нашей стороны — например, если специалист недоступен; в этом случае с вами свяжутся.",
          ],
        },
        {
          heading: "Цены и оплата",
          paragraphs: [
            "Действуют цены, показанные при записи. Онлайн ничего не оплачивается — вы платите на месте. Правила об опозданиях и пропущенных визитах устанавливает {salon}.",
          ],
        },
        {
          heading: "Добросовестное использование",
          paragraphs: [
            "Не используйте сайт во вред ему или другим клиентам — например, для автоматической записи или удержания времени, на которое вы не собираетесь записываться. Чтобы сервис оставался доступным, запросы могут ограничиваться или отклоняться.",
          ],
        },
        {
          heading: "Ответственность",
          paragraphs: [
            "За оказанные услуги отвечает {salon}. Сайт записи предоставляется как есть; мы стараемся, чтобы он был точным и доступным, но не можем гарантировать этого всегда. Ничто в этих условиях не ограничивает ваших прав по закону.",
          ],
        },
        {
          heading: "Изменения и право",
          paragraphs: [
            "Условия могут обновляться; версия на этой странице действует для записей, сделанных после её даты. Применяется законодательство Грузии.",
          ],
        },
      ],
    },
  },
};
