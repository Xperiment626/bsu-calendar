import { EventForm } from "@/components/EventForm";

/**
 * Edit mode. Same component as /events/new - the presence of `itemId` is what
 * switches it, and it also disables the type toggle.
 *
 * Item ids contain braces, so the segment is encoded in the link and decoded
 * here. In Next 15 `params` is a promise.
 */
const EditEventPage = async ({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> => {
  const { id } = await params;
  return <EventForm itemId={decodeURIComponent(id)} />;
};

export default EditEventPage;
