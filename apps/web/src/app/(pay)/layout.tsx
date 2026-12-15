import { Logo } from "@/components/site/logo";

/**
 * The payment page stands alone: our logo and the payment, no shop menus. It also opens over the
 * app, where a whole website around it would leave the shopper wondering where the app went.
 */
export default function PayLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="shell flex justify-center pt-6 sm:pt-8">
        <Logo preload linked={false} />
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
    </>
  );
}
