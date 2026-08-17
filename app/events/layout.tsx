import type { ReactNode } from "react";
import { Box, Container } from "@chakra-ui/react";

import { EnvironmentBanner } from "@/components/EnvironmentBanner";

/**
 * Shell for every /events screen. The app is a single Full screen extension
 * point with client-side routing between the list and the form.
 */
const EventsLayout = ({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element => (
  <Box minH="100vh" bg="chakra-body-bg">
    <Container maxW="6xl" py={{ base: 4, md: 8 }}>
      <EnvironmentBanner />
      {children}
    </Container>
  </Box>
);

export default EventsLayout;
