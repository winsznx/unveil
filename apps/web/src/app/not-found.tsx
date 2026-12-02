import { PublicPage } from "@/components/shell/PublicPage";
import { ButtonLink } from "@/components/ui/ButtonLink";

export default function NotFound() {
  return (
    <PublicPage width="form">
      <div className="space-y-4 py-10">
        <h1 className="text-[2.5rem] leading-[1.08] font-medium tracking-[-0.03em] sm:text-[3.25rem]">We could not find that item or you do not have access.</h1>
        <p className="text-muted">Check the link, or sign in with the account that has access.</p>
        <div className="flex gap-3">
          <ButtonLink href="/">Home</ButtonLink>
          <ButtonLink href="/connect" variant="secondary">Sign in</ButtonLink>
        </div>
      </div>
    </PublicPage>
  );
}
