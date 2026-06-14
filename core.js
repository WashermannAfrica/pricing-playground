/* ============================================================================
   WASHERMANN MONETARY POLICY — SHARED CORE
   ----------------------------------------------------------------------------
   This file is the SINGLE SOURCE OF TRUTH for how V (the Naira value of one
   WashPoint) is computed. The hand calculator page, the simulator page, and
   eventually the production NestJS engine must all use this exact math.
   Pure functions only — no DOM, no globals, no randomness.
   ============================================================================ */
const Core = (() => {

  // Weighted GEOMETRIC mean of factors. weights must sum to 1.
  function costIndex(factors, weights) {
    let s = 0;
    for (const k in factors) s += weights[k] * Math.log(factors[k]);
    return Math.exp(s);
  }

  // One step of the rate engine. Returns the new state for this period.
  // prev = { V, smoothed }  (previous published V and previous smoothed index)
  function step(factors, weights, params, prev) {
    const ci = costIndex(factors, weights);
    const smoothed = params.alpha * ci + (1 - params.alpha) * prev.smoothed;
    const target = params.vBase * smoothed;
    const lo = prev.V * (1 - params.cap), hi = prev.V * (1 + params.cap);
    let capped = Math.min(Math.max(target, lo), hi);
    const capApplied = (target < lo || target > hi);
    const deadbandHeld = Math.abs(capped - prev.V) / prev.V < params.deadband;
    let V = deadbandHeld ? prev.V : capped;
    V = Math.round(V / params.grid) * params.grid;
    return { costIndex: ci, smoothed, target, V, capApplied, deadbandHeld };
  }

  // Same as step(), but also returns every intermediate number so a human
  // can follow (and re-do) the whole calculation on paper. Used by the
  // "work it out yourself" page.
  function stepDetailed(factors, weights, params, prev) {
    const parts = [];
    let product = 1;
    for (const k in factors) {
      const pow = Math.pow(factors[k], weights[k]);
      parts.push({ key: k, factor: factors[k], weight: weights[k], pow });
      product *= pow;
    }
    const base = step(factors, weights, params, prev);
    return {
      ...base,
      parts,                       // each factor^weight
      product,                     // = costIndex (computed the paper way)
      lo: prev.V * (1 - params.cap),
      hi: prev.V * (1 + params.cap),
      movePct: Math.abs(Math.min(Math.max(base.target, prev.V * (1 - params.cap)), prev.V * (1 + params.cap)) - prev.V) / prev.V,
      prev,
    };
  }

  // Applying V at the point of sale.
  const topupRate    = (V, p) => 1 / (V * (1 + p.buySpread));     // WP per ₦1
  const userPay100   = (V, p) => 100 * V * (1 + p.buySpread);     // ₦ a user pays for a 100-WP wash
  const vendorPay100 = (V, p) => 100 * V * (1 - p.payoutSpread);  // ₦ a vendor receives for 100 WP

  return { costIndex, step, stepDetailed, topupRate, userPay100, vendorPay100 };
})();
if (typeof module !== 'undefined') module.exports = Core; // allow node testing
