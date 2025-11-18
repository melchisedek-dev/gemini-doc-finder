import { useState } from "react";
import PDFSidebar from "@/components/PDFSidebar";
import ChatInterface from "@/components/ChatInterface";

const Index = () => {
  const [uploadedPDFs, setUploadedPDFs] = useState<Array<{ id: string; name: string }>>([]);

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <PDFSidebar uploadedPDFs={uploadedPDFs} setUploadedPDFs={setUploadedPDFs} />
      <ChatInterface uploadedPDFs={uploadedPDFs} />
    </div>
  );
};

export default Index;
