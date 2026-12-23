import type { ConsentChoice } from "@/core/sensing/consent";

export type Language = "en" | "ceb";

interface ConsentText {
  title: string;
  intro: string;
  points: { heading: string; body: string }[];
  switches: Record<ConsentChoice, { title: string; description: string }>;
  switchesHeading: string;
  switchesNote: string;
  adult: string;
  accept: string;
  decline: string;
  adultHint: string;
}

/**
 * The essential consent terms (Section 3.7.3). When any wording here changes,
 * raise CONSENT_VERSION in core/sensing/consent.ts so everyone is asked again.
 */
export const CONSENT_TEXT: Record<Language, ConsentText> = {
  en: {
    title: "Welcome to Komyut ta Bai",
    intro:
      "Plan trips across Metro Cebu, adjusted for what commuters report. This is a student research project at UP Cebu. You can plan trips without sharing anything.",
    points: [
      {
        heading: "What is collected",
        body: "Only what you turn on below: your reports, and stop-to-stop travel times worked out on your phone. Raw location points never leave your phone.",
      },
      {
        heading: "Why",
        body: "To check reports against each other, adjust routes, and study how well this works. Other people never see who sent a report.",
      },
      {
        heading: "How long",
        body: "Study data are deleted within one year after the project's final defense. You can delete yours sooner.",
      },
      {
        heading: "Your rights",
        body: "Under the Data Privacy Act (RA 10173) you can see, download, correct, or delete your data, and stop at any time, in the Me tab.",
      },
    ],
    switchesHeading: "What you want to share",
    switchesNote: "All off to start. Trip planning works with everything off.",
    switches: {
      reporting: {
        title: "Reporting",
        description: "Send reports of delays, floods, full vehicles, and road problems. Needs Google sign-in.",
      },
      travel_times: {
        title: "Travel times",
        description: "During a trip you start, share how long each stop-to-stop ride took. The start and end of the trip are left out.",
      },
      ride_sharing: {
        title: "I'm on this ride",
        description: "Show others the stop your vehicle is near while you ride. Your name is never shown.",
      },
      confirm_prompts: {
        title: "Confirmation prompts",
        description: "During a trip, ask me about unconfirmed reports close by.",
      },
      notifications: {
        title: "Notifications",
        description: "Alert me about problems on my active or saved trips while the app is open.",
      },
    },
    adult: "I am 18 or older, and I agree to these terms.",
    adultHint: "Tick the box to share. Under 18? You can still plan trips.",
    accept: "Agree and continue",
    decline: "Just plan trips, share nothing",
  },
  ceb: {
    title: "Maayong pag-abot sa Komyut ta Bai",
    intro:
      "Pagplano og biyahe sa Metro Cebu, nga gipahaom sa mga taho sa mga komyuter. Kini usa ka proyekto sa pagtuon sa estudyante sa UP Cebu. Makaplano ka og biyahe bisan wala kay ipaambit.",
    points: [
      {
        heading: "Unsa ang kolektahon",
        body: "Ang imo lang gi-on sa ubos: imong mga taho, ug ang gidugayon sa biyahe gikan sa usa ka hunonganan ngadto sa sunod, nga gikwenta sa imong telepono. Ang eksaktong lokasyon dili gayod mogawas sa imong telepono.",
      },
      {
        heading: "Ngano",
        body: "Aron itandi ang mga taho sa usag usa, ipahaom ang mga ruta, ug tun-an kon epektibo ba kini. Dili makita sa uban kinsa ang nagpadala sa taho.",
      },
      {
        heading: "Hangtod kanus-a",
        body: "Papason ang datos sa pagtuon sulod sa usa ka tuig human sa katapusang depensa sa proyekto. Mahimo nimong papason ang imo bisan kanus-a.",
      },
      {
        heading: "Imong mga katungod",
        body: "Ubos sa Data Privacy Act (RA 10173), mahimo nimong tan-awon, i-download, tarongon, o papason ang imong datos, ug mohunong bisan kanus-a, didto sa Me.",
      },
    ],
    switchesHeading: "Unsa ang gusto nimong ipaambit",
    switchesNote: "Naka-off tanan sa sinugdan. Makaplano gihapon og biyahe bisan naka-off tanan.",
    switches: {
      reporting: {
        title: "Pagtaho",
        description: "Magpadala og taho bahin sa kalangan, baha, puno nga sakyanan, ug problema sa dalan. Kinahanglan ang Google sign-in.",
      },
      travel_times: {
        title: "Gidugayon sa biyahe",
        description: "Samtang nagbiyahe ka, ipaambit kon pila ka minuto ang matag hunonganan. Dili iapil ang sinugdanan ug katapusan sa biyahe.",
      },
      ride_sharing: {
        title: "Naa ko ani nga sakyanan",
        description: "Ipakita sa uban ang hunonganan nga duol sa imong gisakyan. Dili gayod ipakita ang imong ngalan.",
      },
      confirm_prompts: {
        title: "Mga pangutana sa pagkumpirma",
        description: "Samtang nagbiyahe, pangutan-a ko bahin sa mga taho sa duol nga wala pa makumpirma.",
      },
      notifications: {
        title: "Mga pahibalo",
        description: "Pahibaloa ko kon naay problema sa akong biyahe samtang abli ang app.",
      },
    },
    adult: "18 anyos na ko o pataas, ug miuyon ko niini.",
    adultHint: "I-tsek ang kahon aron makapaambit. Wala pa 18? Makaplano gihapon ka og biyahe.",
    accept: "Mouyon ug mopadayon",
    decline: "Magplano lang og biyahe, walay ipaambit",
  },
};

