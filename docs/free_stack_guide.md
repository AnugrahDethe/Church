# Free-First Development Guide

This document outlines how the Church Management SaaS maintains a 100% free-to-develop architecture.

## Principles
- **No Paid Dependencies**: During development, no credit card or paid subscription should be required.
- **Provider Abstraction**: Any feature that traditionally requires a paid API (e.g., fetching Bible verses, streaming music) must be hidden behind an interface. The default implementation must be a free, rate-limited, or local alternative.

## Stack Breakdown
1. **Frontend**: React Native via Expo is entirely free and open-source.
2. **Backend**: Node.js and Express are free and open-source.
3. **Database & Auth**: Supabase offers a generous free tier for development. You can also run Supabase completely locally using the Supabase CLI if you prefer not to use the cloud hosted free tier.
4. **Storage**: Supabase Storage (Free Tier).

## Future Abstractions to Implement
When implementing advanced features, follow this pattern:

```typescript
// Define the interface
interface BibleProvider {
  getVerse(reference: string): Promise<string>;
}

// Implement a Free version (e.g., using a public free API or local JSON)
class FreeBibleProvider implements BibleProvider { ... }

// Implement a Paid/Premium version later
class PremiumESVBibleProvider implements BibleProvider { ... }
```

By ensuring these abstractions exist from Day 1, the product remains free for development but is instantly ready for production-grade paid services.
