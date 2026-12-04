/**
 * Every text on the site, in Spanish and English, as written in docs/design/public_website.kaku.
 * Spanish is the default (/), English lives under /en/. A page in one language links to the same
 * page in the other (the ES/EN switch and hreflang).
 */
import type { ImageMetadata } from 'astro';
import compraTop from './assets/screens/compra-top.png';
import menuTop from './assets/screens/menu-top.png';
import recetasTop from './assets/screens/recetas-top.png';
import type { IconName } from './icons';
import { legal } from './site';

export type Lang = 'es' | 'en';
export const langs: Lang[] = ['es', 'en'];

export const paths = {
  es: { home: '/', privacy: '/privacidad' },
  en: { home: '/en/', privacy: '/en/privacy' },
} as const;

export type Page = keyof (typeof paths)['es'];

const blank = (value: string | number, placeholder: string) => (value ? String(value) : placeholder);

const fmtDate = (lang: Lang, d: Date) =>
  new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);

type Step = { title: string; body: string; shot: ImageMetadata; alt: string };
type Feature = { icon: IconName; title: string; body: string };
type Section = { id: string; title: string; paragraphs?: string[]; bullets?: string[] };

const shots = { recetasTop, menuTop, compraTop };

export const t = {
  es: {
    htmlLang: 'es',
    meta: {
      homeTitle: 'Tabooki · Del enlace a la mesa',
      homeDescription:
        'Guarda recetas de Instagram, TikTok, YouTube o cualquier blog. Tabooki las convierte en recetas de verdad, prepara el menú de la semana y hace la lista de la compra.',
      privacyTitle: 'Política de privacidad · Tabooki',
      privacyDescription: 'Qué datos guarda Tabooki, para qué los usa, con quién los comparte y cómo pedirnos una copia o que los borremos.',
    },
    anchors: { how: 'como-funciona', features: 'funciones' },
    nav: { how: 'Cómo funciona', features: 'Funciones', privacy: 'Privacidad', signIn: 'Entrar', home: 'Tabooki, inicio', languages: 'Idioma' },
    hero: {
      eyebrow: 'Recetas · Menú · Compra',
      headline: ['Del enlace', 'a la mesa'],
      lead: 'Guarda recetas de Instagram, TikTok, YouTube o cualquier blog. Tabooki las convierte en recetas de verdad, prepara el menú de la semana y hace la lista de la compra.',
      primary: 'Empieza ahora',
      secondary: 'Ver cómo funciona',
      fineprint: ['Entra con Google o con tu email', 'En español e inglés'],
      sourcesLabel: 'Funciona con',
      anyBlog: 'cualquier blog',
      toastKicker: 'RECETA LISTA',
      toastDish: 'Pasta al limón con alcaparras',
      shotAlt: 'La pantalla Hoy de Tabooki: hoy coméis lentejas estofadas con chorizo y cenáis pasta al limón con alcaparras.',
    },
    how: {
      eyebrow: 'CÓMO FUNCIONA',
      title: 'Tres pasos, y a comer',
      lead: 'Tú guardas lo que te apetece cocinar. Tabooki se encarga del resto.',
      steps: [
        {
          title: 'Guarda el enlace',
          body: 'Pega el enlace de un reel, un vídeo o un blog. Tabooki lee la receta, escucha el vídeo y saca los ingredientes y los pasos.',
          shot: shots.recetasTop,
          alt: 'La pantalla Recetas, con las recetas guardadas y un buscador.',
        },
        {
          title: 'Tabooki hace el menú',
          body: 'Comidas y cenas para toda la semana, con lo que os gusta, sin lo que no podéis comer y con el tiempo que tenéis.',
          shot: shots.menuTop,
          alt: 'La pantalla Menú, con los días de la semana y la comida de cada uno.',
        },
        {
          title: 'La compra, hecha',
          body: 'Todo el menú en una lista, sumada y ordenada por pasillos. Compartida con tu casa, y funciona sin cobertura.',
          shot: shots.compraTop,
          alt: 'La pantalla Compra, con la lista de la semana ordenada por pasillos.',
        },
      ] satisfies Step[],
    },
    features: {
      eyebrow: 'FUNCIONES',
      title: 'Pensado para la cocina de casa',
      lead: 'Lo que hace falta entre semana, sin complicaciones.',
      items: [
        { icon: 'chef-hat', title: 'Cocina paso a paso', body: 'Un paso cada vez, con sus ingredientes y sus temporizadores. La pantalla no se apaga.' },
        { icon: 'heart', title: 'Los gustos de casa', body: 'Cuéntale qué no coméis, las alergias y cuánta carne o pescado queréis. El menú lo respeta.' },
        { icon: 'user-plus', title: 'Para toda la casa', body: 'Invita a quien cocina contigo: compartís las recetas, el menú y la lista de la compra.' },
        { icon: 'search', title: 'Busca como hablas', body: 'Escribe «algo ligero con garbanzos» y aparece esa ensalada que guardaste en verano.' },
        { icon: 'package', title: 'Packs de recetas', body: '¿Empiezas de cero? Añade un pack como «Cenas en 20 minutos» y ten menú desde el primer día.' },
        { icon: 'languages', title: 'En español e inglés', body: 'Las recetas se traducen solas, para que cada uno las lea en su idioma.' },
      ] satisfies Feature[],
    },
    cta: {
      title: ['¿Qué comemos', 'esta semana?'],
      lead: 'Crea tu cuenta en un minuto y guarda tu primera receta.',
      button: 'Empieza ahora',
      soon: 'Pronto en iPhone y Android',
    },
    footer: {
      tagline: 'Tu recetario, el menú de la semana y la lista de la compra.',
      app: 'Tabooki',
      legal: 'Legal',
      contact: 'Contacto',
      copyright: '© 2026 Tabooki',
    },
    privacy: {
      eyebrow: 'LEGAL',
      title: 'Política de privacidad',
      updated: `Actualizada el ${fmtDate('es', legal.updated)}`,
      toc: 'En esta página',
      summaryId: 'en-pocas-palabras',
      summaryTitle: 'En pocas palabras',
      summary: [
        'Guardamos lo que Tabooki necesita para funcionar: tu cuenta, tus recetas, vuestros menús y la lista de la compra.',
        'Sin anuncios. No vendemos tus datos ni los usamos para publicidad.',
        'La IA solo lee lo que hace falta: tus recetas, y lo que nos cuentas de los gustos de tu casa.',
        'Pídenos una copia de tus datos, o que borremos tu cuenta, cuando quieras.',
      ],
      sections: [
        {
          id: 'responsable',
          title: 'Quién es responsable',
          paragraphs: [
            `Tabooki (tabooki.xyz) es un servicio de ${blank(legal.controllerName, '[nombre]')}, ${blank(legal.controllerAddress, '[dirección]')}. Para cualquier cosa sobre tus datos, escríbenos a ${legal.email}.`,
          ],
        },
        {
          id: 'datos',
          title: 'Qué datos guardamos',
          bullets: [
            '**Tu cuenta:** tu email, tu nombre, tu idioma y tu contraseña, cifrada. Si entras con Google, también el identificador de tu cuenta de Google; tu contraseña de Google no la vemos nunca.',
            '**Lo que guardas en Tabooki:** los enlaces y recetas que añades, vuestros menús, la lista de la compra, las valoraciones y lo que nos cuentas de los gustos y alergias de tu casa.',
            '**Datos técnicos:** la dirección IP y la hora de cada petición, en los registros del servidor, para la seguridad y para evitar abusos.',
          ],
        },
        {
          id: 'usos',
          title: 'Para qué los usamos',
          paragraphs: [
            'Solo para darte el servicio: leer tus recetas, preparar el menú y la lista de la compra, y compartirlos con las personas de tu casa. Solo te escribimos cuando hace falta (para cambiar la contraseña o si alguien te invita a su casa). No hay anuncios, no vendemos datos y no hacemos perfiles de marketing. La base legal es el contrato que aceptas al crear tu cuenta (art. 6.1.b del RGPD) y, para la seguridad, nuestro interés legítimo (art. 6.1.f).',
          ],
        },
        {
          id: 'proveedores',
          title: 'Con quién los compartimos',
          paragraphs: ['Con estos proveedores, que los tratan por encargo nuestro y solo para esto:'],
          bullets: [
            '**Amazon Web Services (Irlanda, UE):** su servicio Bedrock lee el texto, las fotos y la transcripción de tus recetas para sacar los ingredientes y los pasos, y lo que escribes sobre vuestros gustos.',
            '**OpenRouter (EE. UU.):** transcribe el audio de los vídeos de recetas que no traen subtítulos.',
            '**Google:** solo si entras con Google, para confirmar quién eres.',
            '**Resend:** envía los emails de Tabooki.',
            `**${blank(legal.hostingProvider, '[Proveedor del servidor]')}:** aloja el servidor y la base de datos.`,
          ],
        },
        {
          id: 'cookies',
          title: 'Cookies',
          paragraphs: [
            'Solo las que hacen falta para que sigas con la sesión iniciada: una de sesión y otra de «recordarme», que dura un año. Ni cookies de análisis ni de publicidad.',
          ],
        },
        {
          id: 'plazos',
          title: 'Cuánto tiempo los guardamos',
          paragraphs: [
            `Mientras tengas cuenta. Si la borras, tus datos desaparecen en 30 días, también de las copias de seguridad. Los registros del servidor se borran a los ${blank(legal.logRetentionDays, '[N]')} días.`,
          ],
        },
        {
          id: 'derechos',
          title: 'Tus derechos',
          paragraphs: [
            `Puedes pedirnos ver tus datos, corregirlos, borrarlos, llevártelos o que dejemos de usarlos, escribiendo a ${legal.email}. Si crees que no lo hacemos bien, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).`,
          ],
        },
        {
          id: 'menores',
          title: 'Menores y cambios',
          paragraphs: [
            'Tabooki no es para menores de 14 años. Si cambiamos algo importante de esta política, te avisaremos por email antes de que se aplique.',
          ],
        },
      ] satisfies Section[],
      contactTitle: '¿Dudas?',
      contactBody: 'Escríbenos y te contesta una persona.',
    },
    notFound: { title: 'Esta página no existe', body: 'Puede que el enlace esté mal o que la hayamos movido.', back: 'Volver al inicio' },
  },

  en: {
    htmlLang: 'en',
    meta: {
      homeTitle: 'Tabooki · From the link to the table',
      homeDescription:
        "Save recipes from Instagram, TikTok, YouTube or any blog. Tabooki turns them into proper recipes, plans the week's menu and writes the shopping list.",
      privacyTitle: 'Privacy policy · Tabooki',
      privacyDescription: 'What Tabooki keeps, what it uses it for, who it shares it with, and how to ask for a copy or for it to be deleted.',
    },
    anchors: { how: 'how-it-works', features: 'features' },
    nav: { how: 'How it works', features: 'Features', privacy: 'Privacy', signIn: 'Sign in', home: 'Tabooki, home', languages: 'Language' },
    hero: {
      eyebrow: 'Recipes · Menu · Shopping',
      headline: ['From the link', 'to the table'],
      lead: "Save recipes from Instagram, TikTok, YouTube or any blog. Tabooki turns them into proper recipes, plans the week's menu and writes the shopping list.",
      primary: 'Get started',
      secondary: 'See how it works',
      fineprint: ['Sign in with Google or your email', 'In English and Spanish'],
      sourcesLabel: 'Works with',
      anyBlog: 'any blog',
      toastKicker: 'RECIPE READY',
      toastDish: 'Lemon pasta with capers',
      shotAlt: "Tabooki's Today screen: lentil and chorizo stew for lunch, lemon pasta with capers for dinner.",
    },
    how: {
      eyebrow: 'HOW IT WORKS',
      title: 'Three steps to dinner',
      lead: 'You save what you feel like cooking. Tabooki takes care of the rest.',
      steps: [
        {
          title: 'Save the link',
          body: 'Paste the link to a reel, a video or a blog post. Tabooki reads the recipe, listens to the video and pulls out the ingredients and steps.',
          shot: shots.recetasTop,
          alt: 'The Recipes screen, with saved recipes and a search box.',
        },
        {
          title: 'Tabooki plans the menu',
          body: "Lunches and dinners for the whole week, with what you like, without what you can't eat, and within the time you have.",
          shot: shots.menuTop,
          alt: "The Menu screen, with the days of the week and each day's meals.",
        },
        {
          title: 'Shopping, sorted',
          body: 'The whole menu in one list, added up and sorted by aisle. Shared with your household, and it works offline.',
          shot: shots.compraTop,
          alt: "The Shopping screen, with the week's list sorted by aisle.",
        },
      ] satisfies Step[],
    },
    features: {
      eyebrow: 'FEATURES',
      title: 'Made for cooking at home',
      lead: 'What you need on a weeknight, without the fuss.',
      items: [
        { icon: 'chef-hat', title: 'Cook step by step', body: 'One step at a time, with its ingredients and timers. The screen stays on.' },
        { icon: 'heart', title: "Your household's tastes", body: "Tell it what you don't eat, your allergies and how much meat or fish you want. The menu sticks to it." },
        { icon: 'user-plus', title: 'For the whole household', body: 'Invite whoever cooks with you: you share the recipes, the menu and the shopping list.' },
        { icon: 'search', title: 'Search the way you talk', body: 'Type “something light with chickpeas” and find that salad you saved last summer.' },
        { icon: 'package', title: 'Recipe packs', body: 'Starting from scratch? Add a pack like “20-minute dinners” and have a menu from day one.' },
        { icon: 'languages', title: 'In English and Spanish', body: 'Recipes translate themselves, so everyone reads them in their own language.' },
      ] satisfies Feature[],
    },
    cta: {
      title: ["What's for dinner", 'this week?'],
      lead: 'Create your account in a minute and save your first recipe.',
      button: 'Get started',
      soon: 'Coming soon to iPhone and Android',
    },
    footer: {
      tagline: "Your recipe box, the week's menu and the shopping list.",
      app: 'Tabooki',
      legal: 'Legal',
      contact: 'Contact',
      copyright: '© 2026 Tabooki',
    },
    privacy: {
      eyebrow: 'LEGAL',
      title: 'Privacy policy',
      updated: `Updated on ${fmtDate('en', legal.updated)}`,
      toc: 'On this page',
      summaryId: 'in-short',
      summaryTitle: 'In short',
      summary: [
        'We keep what Tabooki needs to work: your account, your recipes, your menus and your shopping list.',
        "No ads. We don't sell your data or use it for advertising.",
        "AI only reads what it needs: your recipes, and what you tell us about your household's tastes.",
        'Ask us for a copy of your data, or to delete your account, whenever you like.',
      ],
      sections: [
        {
          id: 'controller',
          title: 'Who is responsible',
          paragraphs: [
            `Tabooki (tabooki.xyz) is run by ${blank(legal.controllerName, '[name]')}, ${blank(legal.controllerAddress, '[address]')}. For anything about your data, write to ${legal.email}.`,
          ],
        },
        {
          id: 'data',
          title: 'What we keep',
          bullets: [
            "**Your account:** your email, name, language and your password, encrypted. If you sign in with Google, also your Google account's ID; we never see your Google password.",
            "**What you save in Tabooki:** the links and recipes you add, your menus, the shopping list, your ratings, and what you tell us about your household's tastes and allergies.",
            '**Technical data:** the IP address and time of each request, in the server logs, to keep Tabooki secure and limit abuse.',
          ],
        },
        {
          id: 'use',
          title: 'What we use it for',
          paragraphs: [
            "Only to run the service: reading your recipes, planning the menu and the shopping list, and sharing them with the people in your household. We only email you when we need to (to reset your password, or when someone invites you to their household). There are no ads, we don't sell data and we don't build marketing profiles. The legal basis is the contract you accept when you create your account (art. 6.1.b GDPR) and, for security, our legitimate interest (art. 6.1.f).",
          ],
        },
        {
          id: 'providers',
          title: 'Who we share it with',
          paragraphs: ['With these providers, who handle it on our behalf and only for this:'],
          bullets: [
            '**Amazon Web Services (Ireland, EU):** its Bedrock service reads the text, pictures and transcript of your recipes to pull out ingredients and steps, and what you write about your tastes.',
            '**OpenRouter (USA):** transcribes the audio of recipe videos that have no subtitles.',
            '**Google:** only if you sign in with Google, to confirm who you are.',
            "**Resend:** sends Tabooki's emails.",
            `**${blank(legal.hostingProvider, '[Server provider]')}:** hosts the server and the database.`,
          ],
        },
        {
          id: 'cookies',
          title: 'Cookies',
          paragraphs: [
            'Only the ones Tabooki needs to keep you signed in: a session cookie and a “remember me” cookie that lasts a year. No analytics or advertising cookies.',
          ],
        },
        {
          id: 'retention',
          title: 'How long we keep it',
          paragraphs: [
            `For as long as you have an account. If you delete it, your data is gone within 30 days, from the backups too. Server logs are deleted after ${blank(legal.logRetentionDays, '[N]')} days.`,
          ],
        },
        {
          id: 'rights',
          title: 'Your rights',
          paragraphs: [
            `You can ask to see your data, correct it, delete it, take it with you, or have us stop using it, by writing to ${legal.email}. If you think we're not handling it well, you can complain to the Spanish Data Protection Agency (aepd.es).`,
          ],
        },
        {
          id: 'children',
          title: 'Children and changes',
          paragraphs: [
            "Tabooki is not for children under 14. If we change anything important in this policy, we'll email you before it applies.",
          ],
        },
      ] satisfies Section[],
      contactTitle: 'Questions?',
      contactBody: 'Write to us and a person will answer.',
    },
    notFound: { title: "This page doesn't exist", body: 'The link may be wrong, or we may have moved it.', back: 'Back to the home page' },
  },
} as const;

export type Strings = (typeof t)[Lang];

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The policy's sentences as HTML: **lead-ins** in bold, the contact address and aepd.es as links.
 * Only ever given the strings above, which are escaped first.
 */
export function rich(s: string): string {
  return escape(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(legal.email, `<a href="mailto:${legal.email}">${legal.email}</a>`)
    .replace('aepd.es', '<a href="https://www.aepd.es" rel="noopener">aepd.es</a>');
}
