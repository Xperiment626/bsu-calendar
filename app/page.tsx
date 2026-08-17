import { redirect } from "next/navigation";

/**
 * The Full screen extension point is registered against /events. Anything
 * landing on the root goes straight there.
 */
const Home = (): never => {
  redirect("/events");
};

export default Home;
