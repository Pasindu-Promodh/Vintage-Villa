import React, { useState, useEffect } from "react";
import Container from "@mui/material/Container";
import Box from "@mui/material/Box";
import Markdown from "./modules/components/Markdown";
import Typography from "./modules/components/Typography";
import AppAppBar from "./modules/views/AppAppBar";
import AppFooter from "./modules/views/AppFooter";
import withRoot from "./modules/withRoot";
import { useSeoMeta } from "./modules/useSeoMeta";

function Terms() {
  useSeoMeta({
    title: "Terms of Use | Vintage Villa",
    description:
      "Review the terms and conditions for using the Vintage Villa website and booking services.",
    path: "/terms-of-use",
  });

  const [markdown, setMarkdown] = useState("");

  useEffect(() => {
    fetch("/md/terms.md")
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
            Terms of Use
          </Typography>
          <Markdown>{markdown}</Markdown>
        </Box>
      </Container>
      <AppFooter />
    </React.Fragment>
  );
}

export default withRoot(Terms);
