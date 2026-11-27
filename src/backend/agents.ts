// AI Shopping OS — Multi-Agent System
// Agents: Intent, Search, Memory, DigitalTwin, Recommendation, Review, Price,
//         Budget, Explainability, Cart, Notification
// AHDE: Adaptive Hybrid Decision Engine — decides which agents to run.
// Orchestrator: Coordinates execution.

import { db } from "@/lib/db";
import { llmJson, llmChat } from "@/lib/llm";
import { scoreProduct, buildExplanation } from "@/lib/scoring";
import { evolveTwin, buildInitialTwin } from "@/lib/persona";
import { callModel1Intent, callModel3EvolveTwin } from "./ml-client";
import { searchLiveProducts } from "./live-search";
import { z } from "zod";
import type {
  AgentName,
  AhdePlan,
  IntentResult,
  RecommendationResult,
  DigitalTwin,
  Platform,
} from "@/lib/types";
import type { ProductLike, MemoryLike } from "@/lib/scoring";

// ────────────────────────────────────────────────────────────────────────────
// 1. INTENT DETECTION AGENT
// ────────────────────────────────────────────────────────────────────────────

export async function intentAgent(message: string): Promise<IntentResult> {
  // Check Model 1 (DistilBERT Intent & Slot Extractor)
  try {
    const m1 = await callModel1Intent(message);
    if (m1 && m1.intent) {
      const intentRes: IntentResult = {
        intent: m1.intent,
        category: m1.category || undefined,
        productType: m1.productType || undefined,
        budget: m1.budget || undefined,
        brands: m1.brands || [],
        useCase: m1.useCase || message,
        complexity: (m1.complexity as any) || "simple",
        missing: [],
      };
      return enrichShoppingIntent(intentRes, message);
    }
  } catch (e) {
    console.warn("[intentAgent] Model 1 fallback to LLM:", e);
  }

  const system = `You are the Intent Detection Agent of AI Shopping OS.
Analyze the user's shopping message and return a STRICT JSON object with fields:
{
  "intent": "<product_search | recommendation | comparison | price_tracking | cart | budget | general | greeting>",
  "category": "<specific product type such as frock, dress, jeans, shirt, shoes, laptop, phone, or null>",
  "productType": "<specific product type, or null>",
  "attributes": { "color": "<explicit color or null>", "occasion": "<explicit occasion or null>" },
  "budget": <number or null, in INR>,
  "useCase": "<short string describing use case, or null>",
  "brands": ["<brand names mentioned, lowercase>"],
  "missing": ["<what info is missing to make a good recommendation>"],
  "complexity": "<simple | moderate | complex>"
}
Rules:
- Any natural-language phrase containing a recognizable product term is product_search, even without words like search, find, show, buy, or recommend.
- If the user asks for gift ideas, presents, hampers, or gifts for someone (e.g., "Gift ideas for mom", "gifts for her", "presents for dad"), set intent to "recommendation", complexity to "moderate", category to "gift", and useCase to the user query. Do NOT categorize as phone, laptop, or other tech unless explicitly requested.
- Extract only information explicitly present or reliably represented by the product taxonomy. Do not invent gender, size, material, price, or occasion.
- For short phrases such as "a white frock", return product_search, category frock, and attributes.color white.
- "simple" = single factual question (price, rating)
- "moderate" = comparison or simple search
- "complex" = recommendation with multiple constraints
Return ONLY the JSON. No prose.`;

  const rawResult = await llmJson<IntentResult>(system, message, { temperature: 0.2 });
  let result: IntentResult | null = null;
  try {
    result = rawResult ? intentSchema.parse(rawResult) : null;
  } catch {
    result = null;
  }
  if (!result) {
    // Fallback heuristic intent detection
    const lower = message.toLowerCase();
    let intent = "general";
    if (/^(hi|hello|hey)\b/.test(lower)) intent = "greeting";
    else if (/price|cost|how much/.test(lower)) intent = "price_tracking";
    else if (/compare/.test(lower)) intent = "comparison";
    else if (/recommend|suggest|best|top|good|gift|gifts|present|presents|idea|ideas/.test(lower)) intent = "recommendation";
    else if (/search|find|show|buy|get|looking for/.test(lower)) intent = "product_search";

    const isGift = /\b(gift|gifts|present|presents|hamper|hampers|surprise)\b/i.test(lower);
    const hasRecipient = /\b(for\s+(mom|mother|dad|father|sister|brother|wife|husband|her|him|friend|parents|kids|grandmother|grandpa|daughter|son))\b/i.test(lower);

    const fallback: IntentResult = {
      intent: (isGift || hasRecipient) ? "recommendation" : intent,
      useCase: (isGift || hasRecipient) ? message.trim() : undefined,
      category: isGift ? "gift" : undefined,
      complexity: (isGift || hasRecipient) ? "moderate" : "simple",
      missing: [],
    };
    return enrichShoppingIntent(fallback, message);
  }
  return enrichShoppingIntent(result, message);
}

const intentSchema = z.object({
  intent: z.string(),
  category: z.string().nullable().optional(),
  productType: z.string().nullable().optional(),
  attributes: z.record(z.string(), z.string().nullable()).optional().transform((attributes) =>
    Object.fromEntries(
      Object.entries(attributes || {}).filter(([, attribute]) => attribute != null),
    ) as Record<string, string>
  ),
  budget: z.number().nullable().optional(),
  useCase: z.string().nullable().optional(),
  brands: z.array(z.string()).optional(),
  missing: z.array(z.string()).default([]),
  complexity: z.enum(["simple", "moderate", "complex"]).default("simple"),
}).transform((value) => ({
  ...value,
  category: value.category ?? undefined,
  productType: value.productType ?? undefined,
  useCase: value.useCase ?? undefined,
  budget: value.budget ?? undefined,
}));

export function normalizeProductCategory(text: string): { category?: string; productType?: string } {
  const lower = text.toLowerCase();
  if (/\b(smartphones?|mobiles?|cellphones?|phones?)\b/i.test(lower)) {
    return { category: "phone", productType: "phone" };
  }
  if (/\b(laptops?|notebooks?|macbooks?|chromebooks?)\b/i.test(lower)) {
    return { category: "laptop", productType: "laptop" };
  }
  if (/\b(earbuds?|earphones?|headphones?|headset|airpods?|tws|neckband)\b/i.test(lower)) {
    return { category: "earbuds", productType: "earbuds" };
  }
  if (/\b(smartwatches?|smart\s*watch|wrist\s*watches?|watches?)\b/i.test(lower)) {
    return { category: "watch", productType: "watch" };
  }
  if (/\b(televisions?|smart\s*tvs?|tvs?|oled|qled)\b/i.test(lower)) {
    return { category: "tv", productType: "tv" };
  }
  if (/\b(cameras?|dslrs?|mirrorless|gopro)\b/i.test(lower)) {
    return { category: "camera", productType: "camera" };
  }
  if (/\b(frocks?|dresses?|jeans|shirts?|t-?shirts?|shoes?|sneakers?|jackets?|hoodies?|kurtas?|trousers?|sarees?|dupattas?)\b/i.test(lower)) {
    return { category: "fashion", productType: "fashion" };
  }
  if (/\b(perfumes?|fragrances?|skincare|serums?|creams?|lipsticks?|moisturizers?|cosmetics?)\b/i.test(lower)) {
    return { category: "beauty", productType: "beauty" };
  }
  if (/\b(necklaces?|pendants?|jewelry|jewellery|bracelets?|earrings?)\b/i.test(lower)) {
    return { category: "fashion", productType: "jewelry" };
  }
  return {};
}

const PRODUCT_TERMS = [
  "gift", "hamper", "necklace", "pendant", "jewelry", "perfume", "fragrance", "plaque", "diffuser", "dupatta",
  "smartphone", "smartphones", "laptop", "phone", "earbuds", "tv", "watch", "camera", "appliance", "shirt", "t-shirt",
  "frock", "dress", "jeans", "shoe", "jacket", "hoodie", "kurta", "trousers", "clothing",
  "foundation", "skincare", "sofa", "chair", "headphones",
];

function enrichShoppingIntent(intent: IntentResult, message: string): IntentResult {
  const lower = message.toLowerCase();
  const productTerm = PRODUCT_TERMS.find((term) => new RegExp(`\\b${term.replace("-", "-?")}s?\\b`).test(lower));
  const color = lower.match(/\b(black|white|red|blue|green|yellow|pink|brown|grey|gray|purple|orange)\b/)?.[1];
  const occasion = lower.match(/\b(party|office|formal|casual|wedding|running|sports)\b/)?.[1];
  const budgetMatch = lower.match(/(?:under|below|upto|up to|max(?:imum)? of?|budget\s*(?:of|is)?)\s*(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)(k)?\b/);
  const parsedBudget = budgetMatch
    ? Math.round(Number(budgetMatch[1].replace(/,/g, "")) * (budgetMatch[2] ? 1000 : 1))
    : undefined;

  const isGift = /\b(gift|gifts|present|presents|hamper|hampers|surprise)\b/i.test(lower) ||
    /\bfor\s+(mom|mother|dad|father|sister|brother|wife|husband|parents|her|him|friend|grandmother|grandpa|daughter|son)\b/i.test(lower);
  const normCategory = normalizeProductCategory(message);
  const hasExplicitTech = Boolean(normCategory.category && ["phone", "laptop", "tv", "camera", "earbuds"].includes(normCategory.category));

  if (normCategory.category && !isGift) {
    intent.intent = intent.intent === "comparison" ? intent.intent : "product_search";
    intent.category = normCategory.category;
    intent.productType = normCategory.productType;
    intent.useCase = intent.useCase || message;
  } else if (productTerm && !isGift) {
    intent.intent = intent.intent === "comparison" ? intent.intent : "product_search";
    const normalizedProductType = singularizeProductTerm(productTerm);
    intent.productType = normalizedProductType;
    intent.category = normalizedProductType;
    intent.useCase = intent.useCase || message;
  } else if (isGift && !hasExplicitTech) {
    intent.intent = "recommendation";
    intent.useCase = intent.useCase || message.trim();
    intent.category = "gift";
    intent.productType = undefined;
  }

  intent.attributes = {
    ...(intent.attributes || {}),
    ...(color && !intent.attributes?.color ? { color } : {}),
    ...(occasion && !intent.attributes?.occasion ? { occasion } : {}),
  };
  if (parsedBudget && !intent.budget) intent.budget = parsedBudget;
  if ((productTerm || normCategory.category) && !isGift && (intent.intent === "greeting" || intent.intent === "general")) intent.intent = "product_search";
  if (intent.brands) {
    intent.brands = intent.brands.filter((brand) => !/^(a brands?|brand|branded)$/i.test(brand.trim()));
  }
  return intent;
}

function singularizeProductTerm(term: string): string {
  if (term === "dress" || term === "jeans") return term;
  if (term === "smartphones" || term === "smartphone") return "phone";
  return term.replace(/s$/, "");
}

// ────────────────────────────────────────────────────────────────────────────
// 2. AHDE — ADAPTIVE HYBRID DECISION ENGINE
// ────────────────────────────────────────────────────────────────────────────

export function ahde(
  intent: IntentResult,
  twinConfidence: number,
  hasMemory: boolean
): AhdePlan {
  const required: AgentName[] = [];
  const skipped: AgentName[] = [];
  let modelTier: "fast" | "standard" | "deep" = "standard";
  let parallel = true;

  switch (intent.intent) {
    case "recommendation":
      required.push("search", "memory", "digital_twin", "recommendation", "review", "price", "budget", "explainability");
      modelTier = intent.complexity === "complex" ? "deep" : "standard";
      break;
    case "comparison":
      required.push("search", "review", "price", "recommendation", "explainability");
      skipped.push("budget");
      break;
    case "price_tracking":
      required.push("search", "price", "memory");
      modelTier = "fast";
      break;
    case "search":
      required.push("search", "recommendation");
      modelTier = "fast";
      break;
    case "product_search":
      required.push("search", "recommendation");
      modelTier = "fast";
      break;
    case "cart":
      required.push("cart", "memory");
      modelTier = "fast";
      parallel = false;
      break;
    case "budget":
      required.push("budget", "memory", "digital_twin");
      modelTier = "fast";
      break;
    case "greeting":
      required.push("memory");
      modelTier = "fast";
      break;
    default:
      required.push("search", "memory", "recommendation", "explainability");
  }

  // Skip memory/digital_twin if user disabled them or new user
  if (!hasMemory && required.includes("memory")) {
    required.splice(required.indexOf("memory"), 1);
    skipped.push("memory");
  }
  if (twinConfidence < 10 && required.includes("digital_twin")) {
    // Still run digital_twin but mark as cold-start
  }

  // Default skipped = all - required
  const allAgents: AgentName[] = [
    "intent", "search", "memory", "digital_twin", "recommendation",
    "review", "price", "budget", "explainability", "cart", "notification",
  ];
  allAgents.forEach((a) => {
    if (a !== "intent" && !required.includes(a) && !skipped.includes(a)) {
      skipped.push(a);
    }
  });

  const dataSources = {
    cached: ["product_specs", "review_summaries", "rating"],
    live: intent.intent === "price_tracking" || intent.intent === "comparison"
      ? ["current_price", "stock_status"]
      : ["current_price"],
  };

  const reason = `Intent "${intent.intent}" (${intent.complexity}) → activated ${required.length} agents, skipped ${skipped.length}. Twin confidence ${twinConfidence}%. Model tier: ${modelTier}.`;

  return { requiredAgents: required, skippedAgents: skipped, dataSources, parallel, modelTier, reason };
}

// ────────────────────────────────────────────────────────────────────────────
// 3. SEARCH AGENT — queries the product catalog (mock platform connectors)
// ────────────────────────────────────────────────────────────────────────────

export const SEARCH_STOPWORDS = new Set([
  "for", "the", "and", "with", "this", "that", "from", "are", "was", "some", "any", "all",
  "can", "get", "give", "you", "your", "who", "what", "which", "when", "where", "why", "how",
  "show", "find", "buy", "tell", "need", "want", "like", "best", "good", "top", "ideas", "idea",
  "a", "an", "in", "on", "at", "to", "of", "is", "it", "suggest", "recommend", "something",
  "looking", "please", "me", "my", "our", "their", "her", "his", "them", "item", "items", "product", "products",
  "under", "below", "above", "over", "upto", "budget", "price", "priced", "cost", "costing",
  "rs", "inr", "k", "around", "approx", "between", "less", "more", "than", "cheap", "affordable",
  "within", "max", "maximum", "minimum", "under30k", "under20k", "under40k", "under50k"
]);

function getProductMinPrice(p: any): number {
  if (Array.isArray(p.platformPrices) && p.platformPrices.length > 0) {
    const valid = p.platformPrices.map((pp: any) => pp.price).filter((pr: number) => typeof pr === "number" && pr > 0);
    if (valid.length > 0) return Math.min(...valid);
  }
  return typeof p.basePrice === "number" ? p.basePrice : 0;
}

export function selectDiverseGiftProducts(candidates: ProductLike[], limit = 6): ProductLike[] {
  const buckets: {
    beauty: ProductLike[];
    jewelry_fashion: ProductLike[];
    watch: ProductLike[];
    hamper_home: ProductLike[];
  } = {
    beauty: [],
    jewelry_fashion: [],
    watch: [],
    hamper_home: [],
  };

  for (const p of candidates) {
    const text = `${p.name} ${p.category} ${p.subcategory || ""} ${p.tags || ""}`.toLowerCase();
    if (p.category === "watch" || /\b(watch|smartwatch|wrist\s*watch)\b/i.test(text)) {
      buckets.watch.push(p);
    } else if (p.category === "beauty" || /\b(perfume|fragrance|serum|skincare|body\s*butter|pamper|cosmetics?)\b/i.test(text)) {
      buckets.beauty.push(p);
    } else if (p.category === "fashion" || /\b(necklace|pendant|jewelry|jewellery|bracelet|earring|dupatta|saree)\b/i.test(text)) {
      buckets.jewelry_fashion.push(p);
    } else {
      buckets.hamper_home.push(p);
    }
  }

  const selected: ProductLike[] = [];
  const seenIds = new Set<string>();

  const pickFrom = (list: ProductLike[], count = 1) => {
    let picked = 0;
    for (const item of list) {
      if (picked >= count || selected.length >= limit) break;
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        selected.push(item);
        picked++;
      }
    }
  };

  // Round 1: Select 1 item from each key gift category for broad diversity
  pickFrom(buckets.jewelry_fashion, 1);
  pickFrom(buckets.beauty, 1);
  pickFrom(buckets.watch, 1);
  pickFrom(buckets.hamper_home, 1);

  // Round 2: Fill subsequent slots across categories
  pickFrom(buckets.beauty, 1);
  pickFrom(buckets.jewelry_fashion, 1);
  pickFrom(buckets.hamper_home, 1);
  pickFrom(buckets.watch, 1);

  // Fallback: fill any remaining slots up to limit
  for (const item of candidates) {
    if (selected.length >= limit) break;
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      selected.push(item);
    }
  }

  return selected;
}

export async function searchAgent(
  intent: IntentResult,
  limit = 12
): Promise<ProductLike[]> {
  const requestedType = (intent.productType || intent.category || "").toLowerCase();
  const query = (intent.useCase || requestedType).trim().toLowerCase();
  const isGiftQuery = /\b(gift|gifts|present|presents|hamper|hampers|surprise)\b/i.test(query) ||
    /\b(mom|mother|dad|father|sister|brother|wife|husband|parents|her|him|friend|women)\b/i.test(query) ||
    intent.category === "gift";
  const askedForTech = /\b(phone|smartphone|laptop|pc|macbook|tv|camera|gadget|electronics)\b/i.test(query);

  // 1. Live search on real Indian platforms (Serper / SerpApi)
  let liveProducts: ProductLike[] = [];
  const liveQuery = [
    intent.brands?.[0],
    intent.productType || intent.category,
    intent.useCase,
  ]
    .filter(Boolean)
    .join(" ")
    .trim() || intent.useCase || intent.intent;

  if (liveQuery && !["general", "greeting", "budget", "cart"].includes(liveQuery.toLowerCase())) {
    try {
      liveProducts = await searchLiveProducts(liveQuery, {
        category: intent.category && intent.category !== "gift" ? intent.category : undefined,
        limit,
        budget: intent.budget,
      });
    } catch (liveErr) {
      console.warn("[searchAgent] Live search error, falling back to local DB:", liveErr);
    }
  }

  // 2. GIFT QUERY HANDLING: Combine live + curated DB gift products with multi-category diversity
  if (isGiftQuery && !askedForTech) {
    const allDbProducts = await db.product.findMany({
      where: {
        category: { in: ["beauty", "fashion", "watch", "home"] },
      },
      include: { platformPrices: true },
    });

    const curatedGifts = allDbProducts.filter((p) => {
      const tags = p.tags ? (JSON.parse(p.tags) as string[]) : [];
      const text = `${p.name} ${p.brand} ${p.subcategory || ""} ${tags.join(" ")}`.toLowerCase();
      const isGift = /\b(gift|mom|mother|women|hamper|necklace|perfume|jewelry|decor|plaque|watch|rose|diffuser|candle|pamper|chocolates?|dupatta|gift-set)\b/i.test(text);
      if (!isGift) return false;
      if (intent.budget && getProductMinPrice(p) > intent.budget * 1.05) return false;
      return true;
    });

    const combined = [...liveProducts, ...(curatedGifts as unknown as ProductLike[])];
    if (combined.length > 0) {
      return selectDiverseGiftProducts(combined, limit);
    }
  }

  // 3. CATALOG / CATEGORY SEARCH
  const catalogCategories = new Set(["laptop", "phone", "earbuds", "tv", "watch", "camera", "appliance", "fashion", "beauty", "home"]);
  const catalogCategory = catalogCategories.has(requestedType)
    ? requestedType
    : ["frock", "dress", "jeans", "shirt", "t-shirt", "shoe", "jacket", "hoodie", "kurta", "trousers", "clothing"].some((term) => requestedType.includes(term))
      ? "fashion"
      : undefined;

  const where: any = {};
  if (catalogCategory) {
    where.category = catalogCategory;
  } else if (intent.category && intent.category !== "gift" && catalogCategories.has(intent.category)) {
    where.category = intent.category;
  }

  const brands = (intent.brands || []).map((brand) => brand.trim().toLowerCase()).filter(Boolean);
  const attributes = Object.values(intent.attributes || {}).filter(Boolean).map((attribute) => String(attribute).toLowerCase());
  const typeTokens = requestedType.split(/\s+/).filter((token) => token.length > 2);
  const hasExplicitProductType = Boolean(intent.productType || (intent.category && !catalogCategories.has(requestedType) && requestedType !== "gift"));

  const queryTokens = query
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((token) => token.length > 2 && !SEARCH_STOPWORDS.has(token));

  const all = await db.product.findMany({
    where,
    include: { platformPrices: true },
  });

  const filtered = all.filter((p) => {
    // If user specified a specific category (e.g. phone), strictly reject other categories
    if (intent.category && intent.category !== "gift" && p.category !== intent.category) {
      return false;
    }

    const tags = p.tags ? (JSON.parse(p.tags) as string[]) : [];
    const searchable = [p.name, p.brand, p.subcategory, ...tags]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const tagMatch = queryTokens.length > 0 && tags.some((t) => queryTokens.some((qt) => t.toLowerCase().includes(qt)));
    const brandMatch = brands.some((brand) => p.brand.toLowerCase() === brand);
    const tokenMatch = queryTokens.length > 0 && queryTokens.some((token) => searchable.includes(token));
    const typeMatch = typeTokens.length > 0 && typeTokens.some((token) => searchable.includes(token));
    const attributeMatch = attributes.length === 0 || attributes.every((attribute) => searchable.includes(attribute) || p.specs.toLowerCase().includes(attribute));

    const textMatches = hasExplicitProductType ? typeMatch : (tagMatch || brandMatch || tokenMatch);
    return (textMatches || queryTokens.length === 0) && attributeMatch;
  });

  // Combine live results matching criteria with DB products
  let pool = [...liveProducts, ...(filtered as unknown as ProductLike[])];
  // Deduplicate pool by name / id
  const seenPoolIds = new Set<string>();
  const dedupedPool: ProductLike[] = [];
  for (const p of pool) {
    // Strictly filter by category if non-gift category was specified
    if (intent.category && intent.category !== "gift" && p.category !== intent.category) {
      continue;
    }
    const key = p.name.toLowerCase().trim();
    if (!seenPoolIds.has(key)) {
      seenPoolIds.add(key);
      dedupedPool.push(p);
    }
  }

  // 4. STRICT BUDGET FILTERING
  if (intent.budget) {
    const withinBudget = dedupedPool.filter((p) => getProductMinPrice(p) <= intent.budget! * 1.05);
    if (withinBudget.length > 0) {
      dedupedPool.length = 0;
      dedupedPool.push(...withinBudget);
    }
  }

  return dedupedPool.slice(0, isSpecificProductRequest(intent) ? 1 : limit);
}

function isSpecificProductRequest(intent: IntentResult): boolean {
  if (intent.intent === "recommendation" || intent.intent === "comparison") return false;
  const isGift = /\b(gift|gifts|present|presents|hamper|hampers)\b/i.test(intent.useCase || "") ||
    /\bfor\s+(mom|mother|dad|father|sister|brother|wife|husband|parents|her|him|friend)\b/i.test(intent.useCase || "") ||
    intent.category === "gift";
  if (isGift) return false;
  return intent.intent === "price_tracking" || (intent.intent === "product_search" && Boolean(intent.brands?.length && intent.productType));
}

// ────────────────────────────────────────────────────────────────────────────
// 4. MEMORY AGENT — retrieve & update long-term/semantic memory
// ────────────────────────────────────────────────────────────────────────────

export async function memoryAgent(userId: string, intent: IntentResult): Promise<MemoryLike[]> {
  const memories = await db.memory.findMany({
    where: { userId, type: { in: ["long_term", "semantic", "episodic"] } },
    orderBy: { confidence: "desc" },
    take: 30,
  });
  return memories as unknown as MemoryLike[];
}

export async function updateMemoryFromInteraction(
  userId: string,
  message: string,
  intent: IntentResult
) {
  // Extract preference signals from the message via LLM
  const system = `You are the Memory Agent of AI Shopping OS. From the user's shopping message, extract durable preferences worth remembering.
Return STRICT JSON array of memories, each:
{ "category": "<brand|budget|category|platform|preference|use_case|habit>", "key": "<snake_case_key>", "value": "<string>", "confidence": <0-100>, "type": "<long_term|semantic|session>" }
Only extract SIGNALS that improve future recommendations. Ignore greetings and small talk. If nothing useful, return [].
Return ONLY the JSON array.`;

  const extracted = await llmJson<any[]>(system, message, { temperature: 0.2 });
  if (!extracted || !Array.isArray(extracted)) return;

  for (const m of extracted.slice(0, 5)) {
    // Check if memory with same key exists → bump confidence
    const existing = await db.memory.findFirst({
      where: { userId, key: m.key, category: m.category },
    });
    if (existing) {
      await db.memory.update({
        where: { id: existing.id },
        data: {
          confidence: Math.min(100, existing.confidence + 15),
          value: m.value,
          weight: Math.min(1.5, existing.weight + 0.1),
          updatedAt: new Date(),
        },
      });
    } else {
      await db.memory.create({
        data: {
          userId,
          type: m.type || "long_term",
          category: m.category,
          key: m.key,
          value: m.value,
          confidence: m.confidence || 50,
          weight: 1.0,
          source: "inferred",
        },
      });
    }
  }

  // If intent has budget, store/update budget memory
  if (intent.budget) {
    const existing = await db.memory.findFirst({
      where: { userId, key: "budget_range" },
    });
    if (existing) {
      await db.memory.update({
        where: { id: existing.id },
        data: { value: String(intent.budget), confidence: 80, updatedAt: new Date() },
      });
    } else {
      await db.memory.create({
        data: {
          userId,
          type: "long_term",
          category: "budget",
          key: "budget_range",
          value: String(intent.budget),
          confidence: 70,
          source: "inferred",
        },
      });
    }
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 5. DIGITAL TWIN AGENT — load + evolve behavioral model
// ────────────────────────────────────────────────────────────────────────────

export async function digitalTwinAgent(userId: string): Promise<DigitalTwin | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !user.digitalTwin) return null;
  try {
    return JSON.parse(user.digitalTwin) as DigitalTwin;
  } catch {
    return null;
  }
}

export async function evolveTwinFromInteraction(
  userId: string,
  intent: IntentResult,
  twin: DigitalTwin | null
) {
  if (!twin) return;
  const signal: any = { type: "search" };
  if (intent.intent === "recommendation") signal.type = "comparison";
  if (intent.category) signal.category = intent.category;
  if (intent.brands?.length) signal.brand = intent.brands[0];
  if (intent.budget) signal.budget = intent.budget;

  let evolved = evolveTwin(twin, signal);
  try {
    const lstmEvolved = await callModel3EvolveTwin(twin, signal);
    if (lstmEvolved) {
      evolved = { ...evolved, ...lstmEvolved };
    }
  } catch {
    // Heuristic fallback retained
  }

  // Bump confidence slightly per interaction
  const user = await db.user.findUnique({ where: { id: userId } });
  const newConfidence = Math.min(100, (user?.twinConfidence || 0) + 1);
  await db.user.update({
    where: { id: userId },
    data: {
      digitalTwin: JSON.stringify(evolved),
      twinConfidence: newConfidence,
    },
  });
}

// ────────────────────────────────────────────────────────────────────────────
// 6. RECOMMENDATION AGENT (MARE) — rank products with Shopping Score
// ────────────────────────────────────────────────────────────────────────────

export async function recommendationAgent(
  products: ProductLike[],
  memories: MemoryLike[],
  twin: DigitalTwin | null,
  intent: IntentResult,
  limit = 6
): Promise<RecommendationResult[]> {
  const budget = memories.find((m) => m.key === "budget_range")?.value;
  const ctx = {
    twin,
    memories,
    budget: intent.budget || (budget ? parseInt(budget, 10) : undefined),
    preferredCategories: twin?.preferredCategories,
    preferredBrands: twin?.preferredBrands,
    intent: `${intent.intent}${intent.useCase ? ": " + intent.useCase : ""}`,
  };

  const scored = products.map((p) => {
    const { score, breakdown, bestPlatform, bestPrice, mrp } = scoreProduct(p, ctx);
    const explanation = buildExplanation(p, score, breakdown, ctx, bestPlatform);
    let pros: string[] = [];
    if (Array.isArray(p.pros)) pros = p.pros;
    else if (typeof p.pros === "string") {
      try { pros = JSON.parse(p.pros); } catch { pros = []; }
    }

    let cons: string[] = [];
    if (Array.isArray(p.cons)) cons = p.cons;
    else if (typeof p.cons === "string") {
      try { cons = JSON.parse(p.cons); } catch { cons = []; }
    }

    let specs: Record<string, any> = {};
    if (p.specs && typeof p.specs === "object") specs = p.specs as any;
    else if (typeof p.specs === "string") {
      try { specs = JSON.parse(p.specs); } catch { specs = {}; }
    }
    return {
      productId: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      imageColor: (p as any).imageColor || "#4338ca",
      shoppingScore: score,
      bestPlatform: bestPlatform.platform as Platform,
      bestPrice,
      mrp,
      discount: bestPlatform.discount,
      rating: p.rating,
      reviewCount: p.reviewCount,
      deliveryDays: bestPlatform.deliveryDays,
      scoreBreakdown: breakdown,
      explanation,
      pros,
      cons,
      specs,
      url: bestPlatform.url || (p as any).url,
      imageUrl: (p as any).imageUrl || bestPlatform.imageUrl,
    } as RecommendationResult;
  });

  // When budget is specified, strictly prioritize within-budget products over any over-budget products
  if (ctx.budget) {
    const withinBudget = scored.filter((s) => s.bestPrice <= ctx.budget!);
    const overBudget = scored.filter((s) => s.bestPrice > ctx.budget!);
    withinBudget.sort((a, b) => b.shoppingScore - a.shoppingScore);
    overBudget.sort((a, b) => b.shoppingScore - a.shoppingScore);
    return [...withinBudget, ...overBudget].slice(0, limit);
  }

  // Sort by shopping score descending, take top N
  return scored.sort((a, b) => b.shoppingScore - a.shoppingScore).slice(0, limit);
}

// ────────────────────────────────────────────────────────────────────────────
// 7. REVIEW ANALYSIS AGENT — summarize pros/cons/sentiment
// ────────────────────────────────────────────────────────────────────────────

export async function reviewAgent(productName: string, storedPros: string[], storedCons: string[]): Promise<string> {
  const system = `You are the Review Analysis Agent of AI Shopping OS.
Generate a concise (2-3 sentence) review summary for the product "${productName}".
Known pros: ${storedPros.join(", ")}
Known cons: ${storedCons.join(", ")}
Be balanced and helpful. Do not invent specs. Output prose only, no markdown.`;
  return llmChat(system, `Summarize reviews for ${productName}.`, { temperature: 0.4 });
}

// ────────────────────────────────────────────────────────────────────────────
// 8. PRICE INTELLIGENCE AGENT — historical trend + buy timing advice
// ────────────────────────────────────────────────────────────────────────────

export async function priceAgent(productId: string, currentPrice: number) {
  const history = await db.priceHistory.findMany({
    where: { productId },
    orderBy: { recordedAt: "asc" },
  });
  if (history.length === 0) {
    return { trend: "stable" as const, advice: "Limited price history available.", avgPrice: currentPrice, lowest: currentPrice, highest: currentPrice };
  }
  const prices = history.map((h) => h.price);
  const avg = Math.round(prices.reduce((s, p) => s + p, 0) / prices.length);
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);

  let trend: "rising" | "falling" | "stable" = "stable";
  const recent = prices.slice(-3);
  if (recent[recent.length - 1] > recent[0] * 1.02) trend = "rising";
  else if (recent[recent.length - 1] < recent[0] * 0.98) trend = "falling";

  let advice = "";
  if (currentPrice <= lowest * 1.02) {
    advice = `Excellent time to buy — currently at or near its 8-week low of ₹${lowest.toLocaleString("en-IN")}.`;
  } else if (currentPrice < avg) {
    advice = `Good time to buy — current price is below the 8-week average of ₹${avg.toLocaleString("en-IN")}.`;
  } else if (currentPrice > avg * 1.05) {
    advice = `Consider waiting — current price is above the 8-week average of ₹${avg.toLocaleString("en-IN")}.`;
  } else {
    advice = `Price is around the 8-week average (₹${avg.toLocaleString("en-IN")}). Reasonable to buy if needed.`;
  }

  return { trend, advice, avgPrice: avg, lowest, highest };
}

// ────────────────────────────────────────────────────────────────────────────
// 9. BUDGET AGENT — checks budget constraints
// ────────────────────────────────────────────────────────────────────────────

export async function budgetAgent(intent: IntentResult, memories: MemoryLike[]): Promise<{ budget: number | null; advice: string }> {
  const memBudget = memories.find((m) => m.key === "budget_range");
  const budget = intent.budget || (memBudget ? parseInt(memBudget.value, 10) : null);
  if (!budget) {
    return { budget: null, advice: "No budget specified. Tell me your budget for tighter recommendations." };
  }
  return {
    budget,
    advice: `Filtering recommendations to your ₹${budget.toLocaleString("en-IN")} budget.`,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 10. EXPLAINABILITY AGENT — natural language wrapper for the whole response
// ────────────────────────────────────────────────────────────────────────────

export async function explainabilityAgent(
  intent: IntentResult,
  recs: RecommendationResult[],
  plan: AhdePlan,
  twin: DigitalTwin | null
): Promise<string> {
  const system = `You are the Explainability Agent of AI Shopping OS — a Memory-Augmented Multi-Agent Shopping Intelligence Platform.
Generate a concise, friendly shopping-assistant response based on the recommendation results.
Rules:
- Start with a 1-2 sentence summary of what you understood from the user.
- Mention the Shopping Score of the top pick and a brief reason.
- Mention how many products were compared across how many platforms.
- Keep the response under 120 words. Use natural prose, no markdown headings, no emojis.
- Reference the user's Digital Twin if relevant (e.g., "matches your tech-savvy profile").
- Reference agents used implicitly (e.g., "compared prices, read reviews, and checked your memory").`;

  const top = recs[0];
  const userPayload = `User intent: ${JSON.stringify(intent)}
Twin confidence: ${twin ? "high" : "low"}
Agents used: ${plan.requiredAgents.join(", ")}
Top recommendation: ${top?.name} (${top?.brand}) — Shopping Score ${top?.shoppingScore}/100
Reason: ${top?.explanation}
Total products compared: ${recs.length}
Platforms compared: ${[...new Set(recs.map((r) => r.bestPlatform))].join(", ")}`;

  const reply = await llmChat(system, userPayload, { temperature: 0.6 });
  return reply || `Based on your request, I compared ${recs.length} products across multiple platforms. My top pick is the ${top?.name} with a Shopping Score of ${top?.shoppingScore}/100 — ${top?.explanation}.`;
}

// ────────────────────────────────────────────────────────────────────────────
// 11. CART AGENT — placeholder for cart operations (always requires user confirmation)
// ────────────────────────────────────────────────────────────────────────────

export async function cartAgent(message: string): Promise<string> {
  return `I can help add this to your cart, but per our principles I never complete purchases automatically. You can click "Add to Cart" on the product card and finish checkout on the original platform. Which platform would you like to use?`;
}

// ────────────────────────────────────────────────────────────────────────────
// 12. NOTIFICATION AGENT — generate price drop / sale notifications
// ────────────────────────────────────────────────────────────────────────────

export async function generateNotificationsForUser(userId: string) {
  // Check wishlist items for price drops vs targetPrice or current best
  const wishlist = await db.wishlistItem.findMany({
    where: { userId },
    include: { product: { include: { platformPrices: true } } },
  });
  const created: any[] = [];
  for (const item of wishlist) {
    const prices = item.product.platformPrices;
    if (!prices || prices.length === 0) continue;
    const inStock = prices.filter((p) => p.inStock);
    const candidates = inStock.length > 0 ? inStock : prices;
    const best = candidates.reduce((min, p) => (p.price < min.price ? p : min), candidates[0]);
    if (item.targetPrice && best.price <= item.targetPrice) {
      // Check we haven't already notified recently
      const existing = await db.notification.findFirst({
        where: {
          userId,
          productId: item.productId,
          type: "price_drop",
          createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      });
      if (!existing) {
        const n = await db.notification.create({
          data: {
            userId,
            type: "price_drop",
            title: `Price drop: ${item.product.name}`,
            message: `Now ₹${best.price.toLocaleString("en-IN")} on ${best.platform} — hit your target of ₹${item.targetPrice.toLocaleString("en-IN")}!`,
            productId: item.productId,
          },
        });
        created.push(n);
      }
    }
  }
  return created;
}
