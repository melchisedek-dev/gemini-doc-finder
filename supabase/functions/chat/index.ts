import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log("Chat request received");
    
    const { query, documentIds } = await req.json();

    if (!query || !documentIds || documentIds.length === 0) {
      throw new Error("Query and document IDs are required");
    }

    console.log("Query:", query);
    console.log("Document IDs:", documentIds);

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const QDRANT_URL = Deno.env.get("QDRANT_URL");
    const QDRANT_API_KEY = Deno.env.get("QDRANT_API_KEY");

    if (!LOVABLE_API_KEY || !QDRANT_URL || !QDRANT_API_KEY) {
      throw new Error("Required API keys not configured");
    }

    // Generate embedding for the query
    console.log("Generating query embedding");
    const embeddingResponse = await fetch("https://ai.gateway.lovable.dev/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "text-embedding-3-small",
        input: query,
      }),
    });

    if (!embeddingResponse.ok) {
      const errorText = await embeddingResponse.text();
      console.error("Embedding API error:", embeddingResponse.status, errorText);
      throw new Error("Failed to generate query embedding");
    }

    const embeddingData = await embeddingResponse.json();
    const queryVector = embeddingData.data[0].embedding;

    // Search Qdrant for relevant chunks
    console.log("Searching Qdrant for relevant context");
    const collectionName = "pdf_documents";
    const searchResponse = await fetch(`${QDRANT_URL}/collections/${collectionName}/points/search`, {
      method: "POST",
      headers: {
        "api-key": QDRANT_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        vector: queryVector,
        limit: 5,
        with_payload: true,
        filter: {
          must: [
            {
              key: "documentId",
              match: {
                any: documentIds,
              },
            },
          ],
        },
      }),
    });

    if (!searchResponse.ok) {
      const errorText = await searchResponse.text();
      console.error("Qdrant search error:", searchResponse.status, errorText);
      throw new Error("Failed to search for relevant context");
    }

    const searchData = await searchResponse.json();
    console.log("Found", searchData.result.length, "relevant chunks");

    // Extract relevant text chunks
    const relevantChunks = searchData.result.map((result: any) => result.payload.text);
    const context = relevantChunks.join("\n\n");

    // Generate response using Gemini
    console.log("Generating response with Gemini");
    const chatResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content: "You are a helpful AI assistant that answers questions based on the provided context from PDF documents. Always base your answers on the context provided. If you cannot find the answer in the context, say so clearly.",
          },
          {
            role: "user",
            content: `Context from documents:\n\n${context}\n\nQuestion: ${query}`,
          },
        ],
      }),
    });

    if (!chatResponse.ok) {
      const errorText = await chatResponse.text();
      console.error("Chat API error:", chatResponse.status, errorText);
      
      if (chatResponse.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again later." }),
          {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      
      if (chatResponse.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required. Please add credits to your Lovable AI workspace." }),
          {
            status: 402,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      
      throw new Error("Failed to generate response");
    }

    const chatData = await chatResponse.json();
    const response = chatData.choices[0].message.content;

    console.log("Response generated successfully");

    return new Response(
      JSON.stringify({ response }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error in chat function:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
