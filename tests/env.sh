eval "$(npx -y supabase@3.2.0 status -o env 2>/dev/null | grep -E '^(ANON_KEY|SERVICE_ROLE_KEY|PUBLISHABLE_KEY)=')"
export SB_ANON="$ANON_KEY" SB_SERVICE="$SERVICE_ROLE_KEY" SB_PUB="$PUBLISHABLE_KEY"
