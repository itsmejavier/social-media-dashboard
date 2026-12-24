<?php

namespace Tests\Feature;

use Tests\TestCase;

class ChatbotPageTest extends TestCase
{
    public function test_chatbot_page_uses_the_shared_navigation_and_chat_controls(): void
    {
        $this->get('/chatbot')
            ->assertOk()
            ->assertSee('Chatbot')
            ->assertSee('New chat')
            ->assertSee('Use all data')
            ->assertSee('How many records are there?')
            ->assertSee('AI answers may be wrong. Observational data, not causal evidence.')
            ->assertSee('href="/dashboard"', false)
            ->assertSee('aria-current="page"', false)
            ->assertDontSee('Coming soon');
    }

    public function test_dashboard_uses_the_same_layout_and_navigation(): void
    {
        $this->get('/dashboard')
            ->assertOk()
            ->assertSee('href="/chatbot"', false)
            ->assertSee('Social Media Impact Dashboard')
            ->assertDontSee('Coming soon');
    }
}
