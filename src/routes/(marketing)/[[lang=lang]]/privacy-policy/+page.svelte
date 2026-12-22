<script lang="ts">
    import Card from '$lib/components/card/Card.svelte';
    import Seo from '$lib/components/seo/Seo.svelte';
    import Hreflang from '$lib/components/seo/Hreflang.svelte';
    import { m } from '$lib/paraglide/messages.js';
    import { getLocale } from '$lib/paraglide/runtime';

    // Legal text stays English until a reviewed translation exists (ADR 0028).
    const englishOnly = getLocale() !== 'en';
</script>

<Seo title="Privacy Policy | GymCraft™" metaDescription="Check out how we take care of your privacy" />

<Hreflang />

<Card width="3/4">
    <h1 class="h2 text-center py-10">Privacy Policy</h1>
    {#if englishOnly}<p class="text-center pb-6" lang={getLocale()}>{m.mk_legal_english_only()}</p>{/if}
    <div class="md:w-3/4 m-auto">
        <h2><strong>1. Introduction</strong></h2>
        <p>
            At GymCraft, we are committed to protecting your privacy. This Privacy Policy explains how we collect, use,
            and share your personal information.
        </p>
        <h2><strong>2. Information Collection</strong></h2>
        We collect the following information from you:<br />
        - <strong>Email Address</strong>: To send you updates and notifications.<br />
        - <strong>IP Address</strong>: For security and analytics purposes.
        <h2><strong>3. Use of Information</strong></h2>
        <p>
            We use the information we collect to:<br />
            - Communicate with you about updates to our application.<br />
            - Improve our application and user experience.
        </p>
        <h2><strong>4. Sharing of Information</strong></h2>
        <p>
            We do not sell or rent your personal information to third parties. We may share your information with
            trusted third-party service providers who assist us in operating our application.
        </p>
        <h2><strong>5. Data Security</strong></h2>
        <p>
            We take reasonable measures to protect your personal information from unauthorized access, use, or
            disclosure.
        </p>
        <h2><strong>6. User Rights</strong></h2>
        <p>
            You have the right to access, update, or delete your personal information. To exercise these rights, please
            contact us via contact form.
        </p>
        <h2><strong>7. Cookies and Tracking Technologies</strong></h2>
        <p>
            We use necessary cookies to keep you signed in and to remember your settings. With your consent, we also use
            Google Analytics, which sets its own cookies and sends data about your visit to Google. It stays off unless
            you accept it, and you can change your choice at any time under "Cookie settings" in the footer.
        </p>
        <h2><strong>8. Changes to the Privacy Policy</strong></h2>
        <p>
            We may update this Privacy Policy from time to time. Any changes will be posted on this page, and you are
            encouraged to review this policy periodically.
        </p>
        <h2><strong>9. Contact Information</strong></h2>
        <p>If you have any questions or concerns about this Privacy Policy, please contact us via contact form.</p>
    </div>
</Card>

<style>
    h2 {
        margin-top: 1rem;
    }

    p {
        margin-top: 0.2rem;
    }
</style>
