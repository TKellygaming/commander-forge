import { useState, useEffect } from "react";
import { Search, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion"; 

// We'll fetch from Scryfall API
interface ScryfallCard {
  id: string;
  name: string;
  image_uris?: {
    art_crop: string;
  };
  card_faces?: {
    image_uris: {
      art_crop: string;
    }
  }[];
  colors?: string[];
  color_identity: string[];
  type_line: string;
}

interface CommanderPickerProps {
  onSelect: (commander: any) => void;
  selected: any;
}

export function CommanderPicker({ onSelect, selected }: CommanderPickerProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ScryfallCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  
  // Custom debounce hook implementation since we can't import it easily without installing
  // For now, I'll just use a simple timeout effect inside the component or simple logic
  // Actually, I'll just implement the fetch logic directly with a timeout.

  useEffect(() => {
    const fetchCommanders = async () => {
      setLoading(true);
      try {
        let apiUrl = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(query)}+is:commander&unique=art&order=edhrec`;
        
        // If query is empty, just fetch top commanders
        if (!query) {
          apiUrl = `https://api.scryfall.com/cards/search?q=is:commander&unique=art&order=edhrec`;
        }

        const response = await fetch(apiUrl);
        const data = await response.json();
        if (data.data) {
          setResults(data.data.slice(0, 50)); // Increased limit to 50
        }
      } catch (error) {
        console.error("Failed to fetch commanders", error);
      } finally {
        setLoading(false);
      }
    };

    const timer = setTimeout(fetchCommanders, 500);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="mx-auto mb-5 w-full max-w-2xl">
      <div className="mb-4 text-center">
        <h2 className="mb-1 text-xl font-display text-primary sm:text-2xl">Choose Your Commander</h2>
        <p className="text-sm text-muted-foreground">Find a commander by name.</p>
      </div>

      {!selected ? (
        <div className="relative">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <Input 
              className="pl-10 h-12 bg-card/50 border-white/10 text-lg focus:ring-primary/50 transition-all"
              placeholder="Search commanders"
              value={query}
              aria-label="Search commanders"
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              onFocus={() => setIsOpen(true)}
            />
            {loading && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-primary animate-spin" />
            )}
          </div>

          <AnimatePresence>
            {isOpen && results.length > 0 && (
              <motion.ul
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                id="commander-search-results"
                aria-label="Commander search results"
                className="absolute z-50 mt-2 max-h-[min(400px,55vh)] w-full overflow-y-auto rounded-lg border border-border bg-card shadow-2xl custom-scrollbar"
              >
                {results.map(c => {
                   const image = c.image_uris?.art_crop || c.card_faces?.[0]?.image_uris?.art_crop || "";
                   
                   return (
                    <li key={c.id} className="list-none">
                      <button
                        type="button"
                        onClick={() => {
                          onSelect({
                            id: c.id,
                            name: c.name,
                            image: image,
                            colors: c.color_identity
                          });
                          setIsOpen(false);
                          setQuery("");
                        }}
                        className="flex w-full items-center gap-3 border-b border-white/5 p-3 text-left transition-colors hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary last:border-0"
                      >
                        {image && (
                          <img src={image} alt="" className="h-12 w-12 rounded-full border border-white/10 object-cover" />
                        )}
                        <span>
                          <span className="block font-semibold text-foreground">{c.name}</span>
                          <span className="mt-1 flex gap-1">
                            {c.color_identity.map((col: string) => (
                              <span
                                key={col}
                                aria-label={col}
                                className="h-3 w-3 rounded-full ring-1 ring-white/20"
                                style={{
                                  backgroundColor:
                                    col === 'W' ? '#f0f2c0' :
                                    col === 'U' ? '#b3ceea' :
                                    col === 'B' ? '#a69f9d' :
                                    col === 'R' ? '#eb9f82' :
                                    '#c4d3ca'
                                }}
                              />
                            ))}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative group"
        >
          <Card className="overflow-hidden border-primary/30 bg-card/50 backdrop-blur-sm">
            <div className="h-32 bg-cover bg-center opacity-50 group-hover:opacity-70 transition-opacity duration-500" style={{ backgroundImage: `url(${selected.image})` }} />
            <div className="relative p-4 sm:p-5">
              <img src={selected.image} alt={selected.name} className="absolute -top-9 left-4 h-16 w-16 rounded-full border-4 border-card object-cover shadow-xl sm:left-5 sm:h-20 sm:w-20" />
              <div className="mt-8">
                <h3 className="text-xl font-display font-bold sm:text-2xl">{selected.name}</h3>
                <div className="flex items-center gap-2 mt-2 text-muted-foreground">
                  <span>Legendary Creature</span>
                  <span aria-hidden="true" className="text-secondary">/</span>
                  <span className="flex gap-1">
                    {selected.colors.map((c: string) => c).join("")} Identity
                  </span>
                </div>
              </div>
              <Button 
                variant="ghost" 
                className="absolute top-4 right-4 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                onClick={() => onSelect(null)}
              >
                Change
              </Button>
            </div>
          </Card>
        </motion.div>
      )}
    </div>
  );
}
