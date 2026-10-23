import React, { useEffect, Suspense, lazy } from "react";
import "./App.css";
import { SnackbarProvider } from "notistack";
import {
  BrowserRouter as Router,
  Switch,
  Route,
  useLocation,
} from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";

// Home stays a regular (non-lazy) import since it's the default landing
// page for most visitors - lazy-loading it would add an extra network
// round-trip before the most common page view can render anything.
// Every other route is code-split: visitors only download a page's JS
// when they actually navigate to it, instead of all ~10 pages up front.
import Home from "./pages/Home";
const OurStory = lazy(() => import("./pages/OurStory"));
const ThingsToDo = lazy(() => import("./pages/ThingsToDo"));
const SrilankanCuisine = lazy(() => import("./pages/SrilankanCuisine"));
const Reservations = lazy(() => import("./pages/Reservations"));
const Gallery = lazy(() => import("./pages/Gallery"));
const Contact = lazy(() => import("./pages/Contact"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const Refund = lazy(() => import("./pages/Refund"));

const RouteLoading = () => (
  <Box
    sx={{
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      minHeight: "60vh",
    }}
  >
    <CircularProgress />
  </Box>
);

const ScrollToTop = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
};

const NotFound = () => (
  <div
    style={{
      minHeight: "60vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      padding: 48,
      fontFamily: "sans-serif",
    }}
  >
    <h1>404 — Page not found</h1>
    <p>The page you’re looking for doesn’t exist.</p>
    <a href="/">Return home</a>
  </div>
);

function App() {
  return (
    <React.Fragment>
      <SnackbarProvider maxSnack={4}>
        <Router>
          <ScrollToTop />
          <Suspense fallback={<RouteLoading />}>
            <Switch>
              <Route path="/privacy-policy">
                <Privacy />
              </Route>
              <Route path="/terms-of-use">
                <Terms />
              </Route>
              <Route path="/refund-policy">
                <Refund />
              </Route>
              <Route path="/our-story">
                <OurStory />
              </Route>
              <Route path="/things-todo">
                <ThingsToDo />
              </Route>
              <Route path="/srilankan-cuisine">
                <SrilankanCuisine />
              </Route>
              <Route path="/reservations">
                <Reservations />
              </Route>
              <Route path="/gallery">
                <Gallery />
              </Route>
              <Route path="/contact">
                <Contact />
              </Route>
              <Route path="/faq">
                <FAQ />
              </Route>
              <Route exact path="/">
                <Home />
              </Route>
              <Route path="*">
                <NotFound />
              </Route>
            </Switch>
          </Suspense>
        </Router>
      </SnackbarProvider>
    </React.Fragment>
  );
}

export default App;
