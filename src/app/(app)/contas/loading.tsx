// own Suspense boundary: navigating back from a sub-route (e.g. /contas/[id]) shares this segment, so the boundary in (app)/loading.tsx sits above the re-render and does not apply
export { default } from "../loading";
