/**
 * Which one-tap sign-in providers are switched on. Email codes always work. Google goes live once
 * its OAuth client is set up in Supabase (AUTH_GOOGLE=on); Apple needs an Apple Developer account
 * first. Until then the buttons show as "coming soon" and the server refuses them.
 */
export interface SignInProviders {
  google: boolean;
  apple: boolean;
}

export function signInProviders(): SignInProviders {
  return { google: process.env.AUTH_GOOGLE === "on", apple: false };
}
