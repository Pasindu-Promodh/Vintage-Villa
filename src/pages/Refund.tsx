import React, { useState, useEffect } from "react";
import Container from "@mui/material/Container";
import Box from "@mui/material/Box";
import Markdown from "./modules/components/Markdown";
import Typography from "./modules/components/Typography";
import AppAppBar from "./modules/views/AppAppBar";
import AppFooter from "./modules/views/AppFooter";
import withRoot from "./modules/withRoot";
import { useSeoMeta } from "./modules/useSeoMeta";

function Refund() {
  useSeoMeta({
    title: "Cancellation & Refund Policy | Vintage Villa",
    description:
      "Learn about Vintage Villa's cancellation and refund policy for bookings and reservations.",
    path: "/refund-policy",
  });

  const [markdown, setMarkdown] = useState("");

  useEffect(() => {
    fetch("/md/refund.md")
      .then((response) => response.text())
      .then((responseText) => setMarkdown(responseText));
  }, []);

  if (!markdown) {
    return <div />;
  }

  return (
    <React.Fragment>
      <AppAppBar />
      <Container>
        <Box sx={{ mt: 7, mb: 12 }}>
          <Typography variant="h3" component="h1" gutterBottom marked="center" align="center">
            Cancellation and Refund Policy
          </Typography>
          <Markdown>{markdown}</Markdown>
        </Box>
      </Container>
      <AppFooter />
    </React.Fragment>
  );
}

export default withRoot(Refund);
