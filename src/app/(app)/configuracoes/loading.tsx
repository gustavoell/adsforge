import Loading from "../loading";

// Suspense boundary below the tab strip: when switching tabs the strip stays and only the content becomes a skeleton
export default function SettingsLoading() {
  return <div className="mx-auto w-full max-w-4xl px-4 py-6 lg:px-8"><Loading /></div>;
}
