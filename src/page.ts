import type { CheerioAPI } from 'cheerio';
import type { AuditContext } from './types.js';

/* ── Visible text ─────────────────────────────────────────────── */

const HIDDEN_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'head']);
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'em', 'i', 'kbd', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']);

type Node = { type: string; name?: string; data?: string; children?: Node[] };

function collectText(node: Node, out: string[]): void {
  if (node.type === 'text') { out.push(node.data ?? ''); return; }
  if (node.name && HIDDEN_TAGS.has(node.name)) return;
  const block = !!node.name && !INLINE_TAGS.has(node.name);
  if (block) out.push(' ');
  for (const child of node.children ?? []) collectText(child, out);
  if (block) out.push(' ');
}

/** Text a reader sees: no scripts or styles, and neighbouring blocks kept apart. */
export function visibleText($: CheerioAPI, selector = 'body'): string {
  const out: string[] = [];
  const first = $(selector).get(0);
  if (first) collectText(first as unknown as Node, out);
  return out.join('').replace(/\s+/g, ' ').trim();
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Lower-case words longer than three letters, without punctuation. */
export function topicWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 3);
}

/** The page's own title. An inline SVG can hold a <title> too, which is not one. */
export function pageTitles($: CheerioAPI) {
  return $('title').filter((_, el) => $(el).closest('svg').length === 0);
}

/* ── Structured data ──────────────────────────────────────────── */

export type Schema = Record<string, unknown>;

function isObject(value: unknown): value is Schema {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Every JSON-LD item on the page. Looks inside @graph (how Yoast and many
 * other tools write it), and at a page's main entity and breadcrumb.
 */
export function extractJsonLd($: CheerioAPI): Schema[] {
  const found: Schema[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!isObject(value)) return;
    if (value['@type']) found.push(value);
    visit(value['@graph']);
    visit(value['mainEntity']);
    visit(value['breadcrumb']);
  };
  $('script').each((_, el) => {
    if (!/^\s*application\/ld\+json/i.test($(el).attr('type') ?? '')) return;
    const json = $(el).text()
      .replace(/^\s*(?:\/\/\s*)?(?:<!--|<!\[CDATA\[|\/\*\s*<!\[CDATA\[\s*\*\/)/, '')
      .replace(/(?:(?:\/\/\s*)?(?:-->|\]\]>)|\/\*\s*\]\]>\s*\*\/)\s*$/, '');
    try { visit(JSON.parse(json)); } catch { /* ignore malformed */ }
  });
  return found;
}

/** An item can have several types, and a type can be written as a full URL. */
export function schemaTypes(schema: Schema): string[] {
  const type = schema['@type'];
  return (Array.isArray(type) ? type : [type])
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.replace(/^(?:https?:\/\/schema\.org\/|schema:)/i, ''));
}

export function findSchema(schemas: Schema[], types: Set<string>): Schema | undefined {
  return schemas.find((s) => schemaTypes(s).some((t) => types.has(t)));
}

const words = (list: string): Set<string> => new Set(list.trim().split(/\s+/));

export const ARTICLE_TYPES = words(`
  Article BlogPosting NewsArticle TechArticle ScholarlyArticle SocialMediaPosting LiveBlogPosting
  Report AdvertiserContentArticle SatiricalArticle AnalysisNewsArticle AskPublicNewsArticle
  BackgroundNewsArticle OpinionNewsArticle ReportageNewsArticle ReviewNewsArticle`);

export const WEBPAGE_TYPES = words(`
  WebPage HomePage AboutPage ContactPage CollectionPage ItemPage FAQPage QAPage ProfilePage
  CheckoutPage SearchResultsPage MediaGallery ImageGallery VideoGallery MedicalWebPage RealEstateListing`);

export const PRODUCT_TYPES = words('Product ProductGroup ProductModel IndividualProduct SomeProducts Vehicle Car');

/** Organization and its schema.org subtypes, including the kinds of local business. */
export const ORGANIZATION_TYPES = words(`
  Organization Brand Corporation OnlineBusiness OnlineStore NGO Airline Consortium Cooperative
  EducationalOrganization School HighSchool MiddleSchool ElementarySchool Preschool CollegeOrUniversity
  GovernmentOrganization LibrarySystem MedicalOrganization NewsMediaOrganization PerformingGroup MusicGroup
  DanceGroup TheaterGroup Project FundingAgency ResearchOrganization ResearchProject SportsOrganization
  SportsTeam WorkersUnion PoliticalParty
  LocalBusiness AnimalShelter ArchiveOrganization ChildCare Dentist DryCleaningOrLaundry EmploymentAgency
  InternetCafe Library ProfessionalService RadioStation TelevisionStation RealEstateAgent RecyclingCenter
  SelfStorage ShoppingCenter TouristInformationCenter TravelAgency
  AutomotiveBusiness AutoBodyShop AutoDealer AutoPartsStore AutoRental AutoRepair AutoWash GasStation
  MotorcycleDealer MotorcycleRepair
  EmergencyService FireStation Hospital PoliceStation
  EntertainmentBusiness AdultEntertainment AmusementPark ArtGallery Casino ComedyClub MovieTheater NightClub
  FinancialService AccountingService AutomatedTeller BankOrCreditUnion InsuranceAgency
  FoodEstablishment Bakery BarOrPub Brewery CafeOrCoffeeShop Distillery FastFoodRestaurant IceCreamShop
  Restaurant Winery
  GovernmentOffice PostOffice
  HealthAndBeautyBusiness BeautySalon DaySpa HairSalon HealthClub NailSalon TattooParlor
  HomeAndConstructionBusiness Electrician GeneralContractor HVACBusiness HousePainter Locksmith
  MovingCompany Plumber RoofingContractor
  LegalService Attorney Notary
  LodgingBusiness BedAndBreakfast Campground Hostel Hotel Motel Resort SkiResort VacationRental
  MedicalBusiness MedicalClinic CommunityHealth Dermatology DietNutrition Emergency Geriatric Gynecologic
  Midwifery Nursing Obstetric Oncologic Optician Optometric Otolaryngologic Pediatric Pharmacy Physician
  Physiotherapy PlasticSurgery Podiatric PrimaryCare Psychiatric PublicHealth VeterinaryCare
  SportsActivityLocation BowlingAlley ExerciseGym GolfCourse PublicSwimmingPool SportsClub StadiumOrArena
  TennisComplex
  Store BikeStore BookStore ClothingStore ComputerStore ConvenienceStore DepartmentStore ElectronicsStore
  Florist FurnitureStore GardenStore GroceryStore HardwareStore HobbyShop HomeGoodsStore JewelryStore
  LiquorStore MensClothingStore MobilePhoneStore MovieRentalStore MusicStore OfficeEquipmentStore OutletStore
  PawnShop PetStore ShoeStore SportingGoodsStore TireShop ToyStore WholesaleStore`);

/* ── What kind of page it is ──────────────────────────────────── */

const HUB = /^(?:blogs?|articles?|guides?|resources?|news|posts?|learn|insights?|tutorials?|knowledge[-_]?base|content|academy|library|case[-_]?stud(?:y|ies))$/i;

function segmentsOf(url: string): string[] {
  try { return new URL(url).pathname.split('/').filter(Boolean); } catch { return []; }
}

/** The address is, or sits under, a section such as /blog or /en/guides. */
export function isHubUrl(url: string): boolean {
  return segmentsOf(url).some((s) => HUB.test(s));
}

/** The address looks like one article: /blog/some-post or /2026/04/some-post. */
export function isArticleUrl(url: string): boolean {
  const segments = segmentsOf(url);
  const last = segments[segments.length - 1] ?? '';
  if (last.length < 4 || /^(?:page|category|categories|tags?|author)$/i.test(segments[segments.length - 2] ?? '')) return false;
  if (HUB.test(last)) return false;
  return segments.slice(0, -1).some((s) => HUB.test(s)) || /\/(?:19|20)\d\d\/\d{1,2}\//.test(url);
}

/** The front page, including a language's own front page such as /en or /pt-br. */
export function isHomepage(url: string): boolean {
  const segments = segmentsOf(url);
  return segments.length === 0 || (segments.length === 1 && /^[a-z]{2}(?:[-_][a-z]{2,4})?$/i.test(segments[0]));
}

/** Article checks (author, dates, sources) only make sense on an article. */
export function isArticle({ $, url }: Pick<AuditContext, '$' | 'url'>): boolean {
  if (isHomepage(url)) return false;
  if ($('meta[property="og:type"]').attr('content')?.trim().toLowerCase() === 'article') return true;
  if ($('meta[property="article:published_time"]').length > 0) return true;
  if (findSchema(extractJsonLd($), ARTICLE_TYPES)) return true;
  return isArticleUrl(url);
}

/* ── Dates ────────────────────────────────────────────────────── */

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DATE = `(?:${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH},?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.]\\d{1,2}[/.]\\d{4})`;
const VISIBLE_DATE = new RegExp(`\\b${DATE}`, 'i');
const UPDATED_DATE = new RegExp(`\\b(?:updated|modified|revised|reviewed)\\s*(?:on|:)?\\s*${DATE}`, 'i');

export function hasPublishedDate($: CheerioAPI): boolean {
  return $('time[datetime], [itemprop="datePublished"], meta[property="article:published_time"]').length > 0
    || extractJsonLd($).some((s) => !!s['datePublished'])
    || VISIBLE_DATE.test(visibleText($));
}

export function hasUpdatedDate($: CheerioAPI): boolean {
  return $('[itemprop="dateModified"], meta[property="article:modified_time"], meta[property="og:updated_time"]').length > 0
    || extractJsonLd($).some((s) => !!s['dateModified'])
    || UPDATED_DATE.test(visibleText($));
}

/* ── Robots directives ────────────────────────────────────────── */

const VALUED_DIRECTIVES = new Set(['unavailable_after', 'max-snippet', 'max-image-preview', 'max-video-preview']);

/** Directives Google would follow, from the robots meta tags and the X-Robots-Tag header. */
export function robotsDirectives({ $, headers }: Pick<AuditContext, '$' | 'headers'>): Set<string> {
  const found = new Set<string>();
  const add = (d: string) => {
    if (d === 'none') { found.add('noindex'); found.add('nofollow'); } else if (d) found.add(d);
  };
  $('meta[name]').each((_, el) => {
    if (!/^(?:robots|googlebot)$/i.test($(el).attr('name') ?? '')) return;
    ($(el).attr('content') ?? '').toLowerCase().split(',').forEach((d) => add(d.trim()));
  });
  let agent = '';
  for (const part of (headers['x-robots-tag'] ?? '').toLowerCase().split(',')) {
    let directive = part.trim();
    const named = directive.match(/^([\w-]+)\s*:\s*(.*)$/);
    if (named && !VALUED_DIRECTIVES.has(named[1])) { agent = named[1]; directive = named[2]; }
    if (!agent || agent === 'googlebot') add(directive);
  }
  return found;
}

/** Same site, ignoring http/https and a leading www. */
export function sameSite(a: string, b: string): boolean {
  const host = (u: string) => new URL(u).host.toLowerCase().replace(/^www\./, '');
  try { return host(a) === host(b); } catch { return false; }
}
