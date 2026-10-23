import React, { useEffect, useState } from "react";
import Container from "@mui/material/Container";
import Box from "@mui/material/Box";
import Markdown from "./modules/components/Markdown";
import Typography from "./modules/components/Typography";
import AppAppBar from "./modules/views/AppAppBar";
import AppFooter from "./modules/views/AppFooter";
import withRoot from "./modules/withRoot";
import { useSeoMeta } from "./modules/useSeoMeta";

function Privacy() {
  useSeoMeta({
    title: "Privacy Policy | Vintage Villa",
    description:
      "Read Vintage Villa's privacy policy covering how we collect, use, and protect your personal information.",
    path: "/privacy-policy",
  });

  const [markdown, setMarkdown] = useState("");

  useEffect(() => {
    fetch("/md/privacy.md")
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
            Privacy Policy
          </Typography>
          <Markdown>{markdown}</Markdown>
        </Box>
      </Container>
      <AppFooter />
    </React.Fragment>
  );
}

export default withRoot(Privacy);
