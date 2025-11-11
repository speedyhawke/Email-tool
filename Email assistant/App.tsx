
import React, { useState, useCallback } from 'react';
import { ToneProfile, Email } from './types';
import { generateEmailResponse } from './services/geminiService';
import { v4 as uuidv4 } from 'uuid';

const DEFAULT_TONES: ToneProfile[] = [
  { id: uuidv4(), name: 'Formal', description: 'Uses professional language, proper grammar, and a serious tone. Avoids slang and contractions.' },
  { id: uuidv4(), name: 'Friendly', description: 'Warm, approachable, and conversational. May use contractions and a more relaxed vocabulary.' },
  { id: uuidv4(), name: 'Empathetic', description: 'Shows understanding and compassion for the customer\'s situation. Acknowledges their feelings.' },
  { id: uuidv4(), name: 'Direct & Concise', description: 'Gets straight to the point. Uses short sentences and clear, unambiguous language. Best for simple, factual answers.' },
];

interface UploadedFile {
  name: string;
  content: string;
}

const App: React.FC = () => {
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
  const [rawEmailInput, setRawEmailInput] = useState<string>('');

  const [generatedResponse, setGeneratedResponse] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  // Agent Configuration State
  const [isConfigOpen, setIsConfigOpen] = useState<boolean>(true); // Start open to show new instructions
  const [aiRole, setAiRole] = useState<string>('You are an expert customer support agent.');
  const [tones, setTones] = useState<ToneProfile[]>(DEFAULT_TONES);
  const [selectedTone, setSelectedTone] = useState<ToneProfile>(DEFAULT_TONES[1]);
  
  // Knowledge Base State
  const [agentInboxAddress] = useState<string>('agent-inbox-k7m8p2@email.assistant.ai');
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [policyUrls, setPolicyUrls] = useState<string[]>([]);
  const [currentUrl, setCurrentUrl] = useState<string>('');
  
  const handleProcessEmail = () => {
    setError(null);
    if (!rawEmailInput.trim()) {
      setError("Please paste email content into the box.");
      return;
    }

    try {
      // Improved regex to handle various "From" formats
      const fromMatch = rawEmailInput.match(/From:\s*(.*?)>?\s*<(.*?)>/i) || rawEmailInput.match(/From:\s*([^\n<]*)/i);
      const subjectMatch = rawEmailInput.match(/Subject:\s*(.*)/i);
      
      let senderName = 'N/A';
      let senderEmail = 'N/A';
      let subject = 'No Subject';

      if (fromMatch) {
        if (fromMatch[2]) { // Format: Name <email@domain.com>
            senderName = fromMatch[1].trim().replace(/"/g, '');
            senderEmail = fromMatch[2].trim();
        } else { // Format: email@domain.com or just Name
            senderName = fromMatch[1].trim();
            senderEmail = 'Not found'; // Or try to extract if possible
        }
      }

      if (subjectMatch) {
          subject = subjectMatch[1].trim();
      }

      // Assume the body is everything after the first double newline
      const headerEnd = rawEmailInput.indexOf('\n\n');
      const body = headerEnd !== -1 ? rawEmailInput.substring(headerEnd + 2).trim() : rawEmailInput;

      if (!body) {
        throw new Error("Could not automatically parse the email body. Please ensure the email content is complete.");
      }

      setSelectedEmail({
        id: uuidv4(),
        senderName,
        senderEmail,
        subject,
        body,
        timestamp: new Date().toISOString(),
        read: true,
      });
      setGeneratedResponse('');
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to parse email. Please check the format.");
      setSelectedEmail(null);
    }
  };


  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    const filePromises = Array.from(files).map((file: File) => {
      return new Promise<UploadedFile>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e: ProgressEvent<FileReader>) => {
          if (typeof e.target?.result === 'string') {
            resolve({ name: file.name, content: e.target.result });
          } else {
            reject(new Error(`Failed to read file ${file.name} as text.`));
          }
        };
        reader.onerror = () => reject(new Error(`Error reading file ${file.name}.`));
        reader.readAsText(file);
      });
    });

    Promise.all(filePromises)
      .then((newFiles) => {
        setUploadedFiles((prev) => [...prev, ...newFiles]);
      })
      .catch((err) => {
        console.error('Error reading files:', err);
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to read one or more files. Please ensure they are text-based.',
        );
      });

    event.target.value = '';
  };
  
  const removeFile = (fileName: string) => {
    setUploadedFiles(files => files.filter(file => file.name !== fileName));
  };

  const addUrl = () => {
    if (currentUrl.trim() && !policyUrls.includes(currentUrl.trim())) {
      try {
        new URL(currentUrl.trim());
        setPolicyUrls(prev => [...prev, currentUrl.trim()]);
        setCurrentUrl('');
      } catch (_) {
        setError('Please enter a valid URL.');
      }
    }
  };

  const removeUrl = (urlToRemove: string) => {
    setPolicyUrls(urls => urls.filter(url => url !== urlToRemove));
  };

  const handleToneChange = (id: string, field: 'name' | 'description', value: string) => {
    setTones(currentTones =>
      currentTones.map(tone =>
        tone.id === id ? { ...tone, [field]: value } : tone
      )
    );
  };

  const handleAddTone = () => {
    const newTone: ToneProfile = {
      id: uuidv4(),
      name: 'New Tone',
      description: 'Define the style guide for this tone.',
    };
    setTones(currentTones => [...currentTones, newTone]);
  };

  const handleRemoveTone = (id: string) => {
    if (tones.length <= 1) {
      setError("You must have at least one response tone.");
      return;
    }
    if (selectedTone.id === id) {
      setSelectedTone(tones.find(t => t.id !== id) || tones[0]);
    }
    setTones(currentTones => currentTones.filter(tone => tone.id !== id));
  };


  const handleGenerateResponse = useCallback(async () => {
    if (!selectedEmail) {
      setError('Please process an email to respond to.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setGeneratedResponse('');

    try {
      const response = await generateEmailResponse(selectedEmail.body, aiRole, selectedTone, uploadedFiles, policyUrls);
      setGeneratedResponse(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedEmail, aiRole, selectedTone, uploadedFiles, policyUrls]);

  const handleCopy = () => {
    if (generatedResponse) {
      navigator.clipboard.writeText(generatedResponse);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleSendReply = () => {
    if (!selectedEmail || !generatedResponse) return;

    const subject = `Re: ${selectedEmail.subject}`;
    const body = encodeURIComponent(generatedResponse);
    const mailtoLink = `mailto:${selectedEmail.senderEmail}?subject=${encodeURIComponent(subject)}&body=${body}`;
    window.location.href = mailtoLink;
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200 flex flex-col">
      <header className="text-center py-6 border-b border-slate-700">
        <h1 className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-purple-500">
          AI Email Assistant
        </h1>
        <p className="mt-2 text-slate-400">
          Paste a forwarded email, generate a response, and send your reply in seconds.
        </p>
      </header>
      
      <main className="flex-grow flex flex-col p-6 space-y-6">
        {/* Config & Error */}
        <div>
          {error && (
            <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-lg relative mb-4" role="alert">
              <strong className="font-bold">Error: </strong>
              <span>{error}</span>
            </div>
          )}
          <div className="bg-slate-800/50 border border-slate-700 rounded-xl shadow-lg">
            <button
              onClick={() => setIsConfigOpen(!isConfigOpen)}
              className="w-full flex justify-between items-center p-4 text-left font-semibold text-lg"
            >
              <span>Agent Configuration & Knowledge Base</span>
              <svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 transition-transform duration-300 ${isConfigOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {isConfigOpen && (
              <div className="p-6 pt-0 space-y-8 border-t border-slate-700">
                
                {/* Inbox Connection Instructions */}
                <div>
                    <h3 className="text-base font-semibold mb-3 text-indigo-300">Connect Your Inbox (Secure Forwarding Method)</h3>
                    <div className="bg-slate-900/70 p-4 rounded-lg border border-slate-700 text-sm text-slate-400 space-y-3">
                        <p>To securely process emails from your real inbox, set up automatic forwarding in your email client.</p>
                        <ol className="list-decimal list-inside space-y-2">
                            <li>Your unique AI Agent address is: <strong className="text-indigo-400 font-mono">{agentInboxAddress}</strong></li>
                            <li>In your email client (e.g., Gmail, Outlook), create a rule to automatically forward incoming support emails to this address.</li>
                            <li>When a forwarded email arrives, simply paste its full content into the text box below to start processing.</li>
                        </ol>
                        <p className="text-xs pt-2">
                            <strong className="text-slate-300">Why this method?</strong> This industry-standard approach keeps your email credentials 100% secure, as the app never needs to log in to your account.
                        </p>
                    </div>
                </div>
                
                <hr className="border-slate-700" />
                
                {/* Agent Persona */}
                <div>
                    <h3 className="text-base font-semibold mb-3 text-indigo-300">AI Role Description</h3>
                    <textarea
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-300 focus:ring-2 focus:ring-indigo-500"
                      rows={2}
                      value={aiRole}
                      onChange={(e) => setAiRole(e.target.value)}
                      placeholder="e.g., You are a friendly and helpful support agent..."
                    />
                </div>

                {/* Customizable Tones */}
                <div>
                  <h3 className="text-base font-semibold mb-3 text-indigo-300">Customizable Response Tones</h3>
                  <div className="space-y-4">
                    {tones.map((tone) => (
                      <div key={tone.id} className="grid grid-cols-1 md:grid-cols-5 gap-3 items-center">
                        <input
                          type="text"
                          value={tone.name}
                          onChange={(e) => handleToneChange(tone.id, 'name', e.target.value)}
                          className="md:col-span-1 w-full bg-slate-700 border border-slate-600 rounded-lg p-2 text-slate-200 focus:ring-1 focus:ring-indigo-500"
                          placeholder="Tone Name"
                        />
                          <input
                          type="text"
                          value={tone.description}
                          onChange={(e) => handleToneChange(tone.id, 'description', e.target.value)}
                          className="md:col-span-3 w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-300 focus:ring-2 focus:ring-indigo-500"
                          placeholder="Tone Description / Style Guide"
                        />
                          <button onClick={() => handleRemoveTone(tone.id)} className="md:col-span-1 text-red-400 hover:text-red-300 font-semibold flex items-center justify-center p-2 rounded-lg hover:bg-red-900/50 transition-colors">
                          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                          Remove
                          </button>
                      </div>
                    ))}
                    <button onClick={handleAddTone} className="w-full mt-2 bg-slate-700 text-slate-300 font-semibold py-2 px-4 rounded-lg hover:bg-slate-600 transition-colors">
                      + Add New Tone
                    </button>
                  </div>
                </div>
                
                <hr className="border-slate-700" />

                {/* Knowledge Base */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <p className="block text-sm font-medium text-slate-300">Policy Data Files</p>
                    <label className="w-full flex items-center justify-center px-4 py-3 bg-slate-700 text-slate-300 rounded-lg cursor-pointer hover:bg-slate-600 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                      <span>Upload Files</span>
                      <input type="file" multiple className="hidden" onChange={handleFileChange} accept=".txt,.md,.json" />
                    </label>
                    <ul className="space-y-1 max-h-24 overflow-y-auto">
                      {uploadedFiles.map(file => (<li key={file.name} className="flex justify-between items-center text-xs bg-slate-700/50 p-1.5 rounded"><span className="truncate pr-2">{file.name}</span><button onClick={() => removeFile(file.name)} className="text-red-400 hover:text-red-300">&times;</button></li>))}
                    </ul>
                  </div>
                  <div className="space-y-3">
                    <p className="block text-sm font-medium text-slate-300">Policy Data URLs</p>
                    <div className="flex gap-2">
                      <input type="url" className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-300 focus:ring-2 focus:ring-indigo-500" placeholder="https://yourcompany.com/policy" value={currentUrl} onChange={(e) => setCurrentUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addUrl()} />
                      <button onClick={addUrl} className="bg-indigo-600 text-white font-semibold py-2 px-4 rounded-lg hover:bg-indigo-700">Add</button>
                    </div>
                    <ul className="space-y-1 max-h-24 overflow-y-auto">
                      {policyUrls.map(url => (<li key={url} className="flex justify-between items-center text-xs bg-slate-700/50 p-1.5 rounded"><span className="truncate pr-2">{url}</span><button onClick={() => removeUrl(url)} className="text-red-400 hover:text-red-300">&times;</button></li>))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Email Input */}
        <div className="bg-slate-800/50 p-4 rounded-xl shadow-lg border border-slate-700 flex flex-col space-y-3">
            <label htmlFor="email-input" className="text-lg font-semibold">Paste Forwarded Email Content Here</label>
            <textarea
              id="email-input"
              className="w-full h-40 bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-300 focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
              placeholder={'e.g.,\n---------- Forwarded message ---------\nFrom: John Doe <john.doe@example.com>\nDate: Tue, Jul 30, 2024 at 10:00 AM\nSubject: Question about my order\nTo: <agent-inbox-k7m8p2@email.assistant.ai>\n\nHi there,...'}
              value={rawEmailInput}
              onChange={(e) => setRawEmailInput(e.target.value)}
            />
            <button onClick={handleProcessEmail} className="bg-indigo-600 text-white font-semibold py-2.5 px-4 rounded-lg hover:bg-indigo-700 disabled:bg-indigo-800 transition-colors">
              Process Email
            </button>
        </div>
        
        {/* Email & Response Section */}
        {selectedEmail && (
          <div className="flex-grow grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
            {/* Email Viewer */}
            <div className="bg-slate-800/50 p-6 rounded-xl shadow-lg border border-slate-700 flex flex-col">
              <div className="border-b border-slate-700 pb-3 mb-3">
                <h3 className="text-xl font-bold">{selectedEmail.subject}</h3>
                <p className="text-sm text-slate-400">From: {selectedEmail.senderName} &lt;{selectedEmail.senderEmail}&gt;</p>
              </div>
              <div className="whitespace-pre-wrap text-slate-300 overflow-y-auto flex-grow">
                {selectedEmail.body}
              </div>
            </div>

            {/* AI Response */}
            <div className="bg-slate-800/50 p-6 rounded-xl shadow-lg border border-slate-700 flex flex-col space-y-4">
                <div>
                  <h3 className="text-sm font-medium text-slate-300 mb-3">Response Tone</h3>
                  <div className="flex flex-wrap gap-2">
                    {tones.map((tone) => (
                      <button key={tone.id} onClick={() => setSelectedTone(tone)} className={`px-3 py-1.5 text-sm font-medium rounded-full transition-all ${tone.id === selectedTone?.id ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}>
                        {tone.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex-grow flex flex-col">
                  <textarea
                    id="generated-response"
                    className="w-full h-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-300 focus:ring-2 focus:ring-indigo-500 flex-grow min-h-[150px]"
                    placeholder={isLoading ? 'The AI is thinking...' : 'AI response will appear here...'}
                    value={generatedResponse}
                    onChange={(e) => setGeneratedResponse(e.target.value)}
                    readOnly={isLoading}
                  />
                </div>
                  <div className="flex gap-2 flex-wrap">
                    <button onClick={handleGenerateResponse} disabled={isLoading} className="flex-grow flex items-center justify-center bg-indigo-600 text-white font-semibold py-2.5 px-4 rounded-lg hover:bg-indigo-700 disabled:bg-indigo-800 disabled:cursor-not-allowed transition-all">
                      {isLoading ? ( <><svg className="animate-spin -ml-1 mr-3 h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Generating...</> ) : 'Generate Response'}
                    </button>
                    <button onClick={handleCopy} disabled={!generatedResponse || isLoading} className="flex items-center text-sm bg-slate-700 text-slate-300 px-3 py-1.5 rounded-md hover:bg-slate-600 disabled:opacity-50 transition-colors">
                        {isCopied ? 'Copied!' : 'Copy'}
                    </button>
                    <button onClick={handleSendReply} disabled={!generatedResponse || isLoading} className="flex-grow flex items-center justify-center bg-green-600 text-white font-semibold py-2.5 px-4 rounded-lg hover:bg-green-700 disabled:bg-green-800 disabled:cursor-not-allowed transition-all">
                      Send Reply
                    </button>
                </div>
            </div>
          </div>
        )}

        {!selectedEmail && (
            <div className="flex-grow flex items-center justify-center text-center py-10">
              <p className="text-slate-500">Paste a forwarded email above and click 'Process Email' to get started.</p>
            </div>
        )}
      </main>
    </div>
  );
};

export default App;
