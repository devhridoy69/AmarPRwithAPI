// Public landing data as ONE cacheable GET.
//
// Before: every homepage visit fired 3 POST /api/db/query calls
// (doctors, pricing, appointment settings) and every doctor-profile
// visit fired 2. POSTs are never CDN-cached, so each one was a Vercel
// function invocation + a Supabase query. This endpoint returns the
// same three public sys rows in one GET with CDN cache headers, so
// Vercel's edge serves most visits without invoking the function at
// all. All three rows are already in PUBLIC_SYS_ROWS (anyone may read
// them via the gateway), so nothing new is exposed.
//
// Freshness: s-maxage=120 means an admin edit (doctor/pricing/appointment
// on-off) can take up to ~2 minutes to appear on the landing/profile.
// The booking page itself and the server-side booking block stay fresh,
// so a closed appointment still cannot be booked in that window.

export const PUBLIC_LANDING_ROWS = [
  'sys_landing_doctors',
  'sys_landing_pricing',
  'sys_doctor_appointment_settings'
];

export const PUBLIC_LANDING_CACHE_CONTROL =
  'public, max-age=60, s-maxage=120, stale-while-revalidate=86400';

// Pure builder (unit-tested): rows -> response payload. Missing rows
// become null so the client keeps its existing fallback behavior.
export function buildPublicLandingPayload(rows) {
  const byId = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row && row.id) byId[row.id] = row.full_data ?? null;
  }
  return {
    doctors: byId.sys_landing_doctors ?? null,
    pricing: byId.sys_landing_pricing ?? null,
    appointmentSettings: byId.sys_doctor_appointment_settings ?? null
  };
}

export function registerPublicLandingRoute(app, getServerSupabase) {
  // Per-instance 60s cache: even CDN misses within a minute share one
  // Supabase query on a warm instance.
  let cached = null;
  let cachedAt = 0;

  app.get('/api/public/landing', async (req, res) => {
    try {
      const now = Date.now();
      if (!cached || now - cachedAt > 60 * 1000) {
        const { data, error } = await getServerSupabase()
          .from('prescriptions')
          .select('id, full_data')
          .in('id', PUBLIC_LANDING_ROWS);
        if (error) throw new Error(error.message);
        cached = buildPublicLandingPayload(data);
        cachedAt = now;
      }
      res.set('Cache-Control', PUBLIC_LANDING_CACHE_CONTROL);
      return res.status(200).json({ data: cached, error: null });
    } catch (err) {
      // Never cache failures at the CDN.
      res.set('Cache-Control', 'no-store');
      return res.status(500).json({
        data: null,
        error: { message: err?.message || 'Internal server error' }
      });
    }
  });
}
