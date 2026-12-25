@extends('layouts.dashboard')

@section('document-title', 'Chatbot · Social Media Impact')
@section('active-page', 'chatbot')
@section('topbar-label', 'Social Media Impact Chatbot')
@section('shell-class', 'chatbot-shell')

@section('page-assets')
    @vite('resources/js/chatbot.js')
@endsection

@section('content')
    <header class="page-header chatbot-page-header">
        <div>
            <p class="eyebrow">Survey assistant</p>
            <h1>Chatbot</h1>
            <p class="page-intro">Ask about the social media survey results and comparisons.</p>
        </div>
        <button id="new-chat" class="button button-secondary" type="button">New chat</button>
        <svg class="page-header-art" viewBox="0 0 360 200" aria-hidden="true" focusable="false">
            <path d="M0 151c47-36 89-46 137-17 46 28 92 34 223-40v106H0z" fill="var(--color-coral-soft)" opacity=".78"></path>
            <path d="M0 174c62-32 106-30 155-8 48 22 105-1 205-45v79H0z" fill="var(--color-coral)" opacity=".18"></path>
            <path d="M242 165c22-31 33-67 31-108m0 38c-20-4-32-17-33-37 20 1 34 13 33 37m1 1c20-13 39-12 54 3-14 17-32 18-54-3m-1 19c-18-12-23-29-15-47 18 8 25 23 15 47m1-24c16-18 34-22 52-10-10 20-28 25-52 10" fill="none" stroke="var(--color-accent)" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" opacity=".48"></path>
        </svg>
    </header>

    <section class="chat-context" aria-label="Current data context">
        <div class="chat-context-copy">
            <p class="chat-context-label">Using dashboard filters</p>
            <div id="chat-active-filters" class="chat-active-filters" role="status" aria-live="polite">Loading filters…</div>
        </div>
        <p id="chat-record-count" class="chat-record-count">Loading records…</p>
        <button id="use-all-data" class="button button-secondary" type="button">Use all data</button>
    </section>

    <section id="chat-conversation" class="chat-conversation" aria-label="Chat conversation" aria-live="polite">
        <div id="chat-empty-state" class="chat-empty-state">
            <p class="chat-empty">Your conversation will appear here. Choose an example or type a question.</p>
            <section class="chat-examples" aria-label="Example questions">
                <p class="chat-examples-label">Try asking</p>
                <div class="chat-example-list">
                    <button class="chat-example" type="button">How many records are there?</button>
                    <button class="chat-example" type="button">Compare average stress by daily usage category.</button>
                    <button class="chat-example" type="button">How does sleep duration differ by late-night usage?</button>
                    <button class="chat-example" type="button">Compare GPA and mental health across usage categories.</button>
                </div>
            </section>
        </div>
    </section>

    <form id="chat-form" class="chat-composer">
        <label for="chat-input" class="chat-input-label">Your question</label>
        <div id="chat-recommendations" class="chat-recommendations" aria-label="Suggested questions" hidden>
            <div id="chat-recommendation-list" class="chat-recommendation-list" role="group" aria-label="Suggested questions"></div>
            <button id="chat-more-recommendations" class="button button-secondary chat-more-recommendations" type="button">More</button>
        </div>
        <div class="chat-composer-row">
            <textarea id="chat-input" name="message" rows="1" maxlength="2000" placeholder="Ask a question about this dataset…" required></textarea>
            <button id="chat-send" class="button button-primary chat-send-button" type="submit" aria-label="Send" title="Send">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M3.5 11.7 20.5 3.5l-6.2 17-3.2-7.1-7.6-1.7Zm7.6 1.7 4.4-4.3"></path>
                </svg>
            </button>
        </div>
        <p class="chat-note">AI answers may be wrong. Observational data, not causal evidence.</p>

        <div id="chat-error" class="chat-error" role="alert" hidden>
            <p id="chat-error-message"></p>
            <button id="chat-retry" class="button button-secondary" type="button">Try again</button>
        </div>
    </form>
@endsection
