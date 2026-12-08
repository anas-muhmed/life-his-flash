# Zoe HIS experience preview

Run `npm run zoe:preview` and open [the local review](http://127.0.0.1:4184/zoe-preview/). Sign in with **Use demo credentials**. **Review controls** switches the two sign-in layouts, compares Fold assembly and Diagonal reveal, and sets fast, slow or failed responses. **Simulate initial load** can enter the synthetic workspace directly for motion review. Session expiry returns to the sign-in form.

The preview uses the existing Services & Tariff component, category filter, controls, and catalogue styles. Its fixture adapter stores edits in memory for the current tab. A reload restores only the role and hospital selection from session storage. The Company Super Admin directory, authentication, latency, workspace switching and recovery are presentational simulations. Standard application entry points, APIs, and database settings are separate from this Vite configuration.

The supplied 64 × 82 WebP is the single source for the logo, favicon and final frame of both animation treatments. The architectural background is an interpretation built from CSS polygons. To replace the source, update `logo-icon.webp` or the asset references in `brand.js` and `index.html`, then verify the logo size and masks in `preview.css`. That stylesheet owns the palette, logo-specific geometry, and separate durations for ordinary interface motion.

For later integration, map entrance and feedback states to the existing staff session, company operator session, workspace readiness and request lifecycles. Keep the catalogue component and production authorization paths. Use the scope and state transitions in this preview to guide review before changing the normal entry points.
