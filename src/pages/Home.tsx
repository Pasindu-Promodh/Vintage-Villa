import * as React from "react";
import Explore from "./modules/views/Explore";
import ProductSmokingHero from "./modules/views/ProductSmokingHero";
import AppFooter from "./modules/views/AppFooter";
import Introduction from "./modules/views/Introduction";
import Luxury from "./modules/views/Luxury";
import Location from "./modules/views/Location";
// import JoinUs from "./modules/views/JoinUs"; // Hidden: newsletter signup isn't wired to anything real yet. Component kept as-is for when it is.
import AppAppBar from "./modules/views/AppAppBar";
import withRoot from "./modules/withRoot";
import Culinary from "./modules/views/Culinary";
import Testimonials, { testimonials } from "./modules/views/Testimonials";
import { useSeoMeta } from "./modules/useSeoMeta";
import { useStructuredData } from "./modules/useStructuredData";

function Index() {
  useSeoMeta({
    title: "Vintage Villa – Luxury Eco Kabana in Knuckles | Book Direct",
    description:
      "Escape to Vintage Villa, a luxury eco kabana in the Knuckles Mountains, Sri Lanka. Stunning views, trekking access, organic food. Book direct for best rates.",
    path: "/",
  });

  // Built from the same testimonials shown on this page. No aggregateRating
  // here deliberately - that would need a real, currently-accurate rating
  // figure pulled from Google/TripAdvisor, which isn't something to
  // estimate or guess at in code. reviewRating is only included for the
  // one testimonial whose rating is actually stated in its visible text.
  useStructuredData("home-reviews", {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: "Vintage Villa",
    url: "https://vintagevilla.lk",
    review: testimonials.map((t) => ({
      "@type": "Review",
      author: { "@type": "Person", name: t.name },
      reviewBody: t.quote,
      ...(t.rating
        ? {
            reviewRating: {
              "@type": "Rating",
              ratingValue: t.rating,
              bestRating: 5,
            },
          }
        : {}),
    })),
  });

  return (
    <React.Fragment>
      <AppAppBar />
      <Introduction />
      <Luxury />
      <Explore />
      <Culinary />
      <Location />
      <Testimonials />
      {/* <JoinUs /> */}
      <ProductSmokingHero />
      <AppFooter />
    </React.Fragment>
  );
}

export default withRoot(Index);
