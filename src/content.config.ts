import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import locations from './data/locations.json';

const locationIds = locations.map((l) => l.stable_id) as [string, ...string[]];
const publishStatus = z.enum(['draft', 'published']);

const faq = z.array(z.object({ q: z.string().min(5), a: z.string().min(10) })).default([]);

const services = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/services' }),
  schema: z
    .object({
      slug: z.string().regex(/^[a-z0-9-]+$/),
      order: z.number().int(),
      title: z.string().min(5).max(80),
      h1: z.string().min(5),
      metaTitle: z.string().min(10).max(65),
      metaDescription: z.string().min(50).max(160),
      summary: z.string().min(20),
      forWho: z.array(z.string()).min(1),
      capabilities: z.array(z.string()).min(1),
      process: z.array(z.string()).default([]),
      notIncluded: z.array(z.string()).default([]),
      quoteNeeds: z.array(z.string()).default([]),
      proof: z.array(z.string()).default([]),
      faq,
      needsOwnerConfirmation: z.boolean().default(true),
      reviewed_at: z.string().nullable().default(null),
      publish_status: publishStatus,
    })
    .strict(),
});

const routes = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/routes' }),
  schema: z
    .object({
      origin_id: z.enum(locationIds),
      destination_id: z.enum(locationIds),
      demo: z.boolean().default(false),
      service_types: z.array(z.enum(['nguyen-chuyen', 'hang-ghep', 'may-moc', 'dinh-ky'])).min(1),
      summary: z.string().min(40),
      pickup_areas: z.array(z.string()).default([]),
      delivery_areas: z.array(z.string()).default([]),
      constraints: z.array(z.string()).default([]),
      packing_notes: z.array(z.string()).default([]),
      pricing_optional: z
        .object({ from_vnd: z.number().positive(), unit: z.string(), conditions: z.string(), updated_at: z.string(), source: z.string() })
        .nullable()
        .default(null),
      transit_optional: z.object({ text: z.string(), updated_at: z.string(), source: z.string() }).nullable().default(null),
      faq,
      case_example: z.string().nullable().default(null),
      evidence: z.array(z.object({ type: z.string(), ref: z.string(), date: z.string() })).default([]),
      service_confirmed: z.boolean().default(false),
      editorial_approved: z.boolean().default(false),
      reviewer: z.string().nullable().default(null),
      reviewed_at: z.string().nullable().default(null),
      publish_status: publishStatus,
    })
    .strict()
    .refine((r) => r.origin_id !== r.destination_id, { message: 'Điểm đi và điểm đến phải khác nhau' })
    .refine(
      (r) =>
        r.publish_status === 'draft' ||
        (r.service_confirmed && r.editorial_approved && !!r.reviewed_at && !!r.reviewer && r.evidence.length > 0 && !r.demo),
      { message: 'Tuyến published phải có service_confirmed, editorial_approved, reviewer, reviewed_at, evidence và không phải demo' },
    ),
});

export const collections = { services, routes };
