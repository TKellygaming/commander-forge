import { motion } from "framer-motion";
import heroBg from "@assets/generated_images/dark_mystical_magic_background.png";

export function Hero() {
  return (
    <div className="relative h-[205px] w-full overflow-hidden flex items-center justify-center sm:h-[235px] md:h-[275px]">
      {/* Background with overlay */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${heroBg})` }}
      >
        <div className="absolute inset-0 bg-background/65 backdrop-blur-[2px]" />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/15 to-background/25" />
      </div>

      <div className="relative z-10 container mx-auto px-5 pt-10 text-center">
        <motion.h1 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-2 text-4xl font-display font-bold text-white text-glow sm:text-5xl md:text-6xl"
        >
          Forge Your Legend
        </motion.h1>
        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mx-auto max-w-xl text-sm text-foreground/70 sm:text-base"
        >
          Build a Commander deck your way.
        </motion.p>
      </div>
    </div>
  );
}
