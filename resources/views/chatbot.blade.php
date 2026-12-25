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
            <h1>Chatbot</h1>
            <p class="page-intro">Ask about the social media survey results and comparisons.</p>
        </div>
        <button id="new-chat" class="button button-secondary" type="button">New chat</button>
    </header>

    <section class="chat-context" aria-label="Current data context">
        <div class="chat-context-copy">
            <p class="chat-context-label">Using dashboard filters</p>
            <p id="chat-active-filters" class="chat-active-filters" role="status" aria-live="polite">Loading filters…</p>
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
            <button id="chat-send" class="button button-primary" type="submit">Send</button>
        </div>
        <p class="chat-note">AI answers may be wrong. Observational data, not causal evidence.</p>

        <div id="chat-error" class="chat-error" role="alert" hidden>
            <p id="chat-error-message"></p>
            <button id="chat-retry" class="button button-secondary" type="button">Try again</button>
        </div>
    </form>
@endsection
