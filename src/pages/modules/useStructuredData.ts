import { useEffect } from "react";

/**
 * Injects (or removes) a page-specific JSON-LD <script type="application/ld+json">
 * tag in <head>, identified by `id` so it can be cleanly replaced/removed as
 * data changes or the route unmounts - this is in addition to, not a
 * replacement for, the site-wide LodgingBusiness schema already in index.html.
 *
 * Pass `data: null` (e.g. while content is still loading) to remove the tag
 * rather than publish a script with incomplete/invalid content.
 */
export function useStructuredData(id: string, data: object | null) {
  useEffect(() => {
    const existing = document.head.querySelector<HTMLScriptElement>(
      `script[data-structured-data-id="${id}"]`
    );

    if (!data) {
      existing?.remove();
      return;
    }

    const script = existing ?? document.createElement("script");
    script.type = "application/ld+json";
    script.setAttribute("data-structured-data-id", id);
    script.textContent = JSON.stringify(data);
    if (!existing) document.head.appendChild(script);

    return () => {
      // Only remove on unmount, not on every data change, so it doesn't
      // flicker in and out between re-renders with the same id.
    };
  }, [id, data]);

  useEffect(() => {
    return () => {
      document.head
        .querySelector<HTMLScriptElement>(`script[data-structured-data-id="${id}"]`)
        ?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}
