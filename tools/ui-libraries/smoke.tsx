// Browser test fixture only. No application entry point imports this file.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DragDropProvider, useDraggable } from '@dnd-kit/react';
import NumberFlow from '@number-flow/react';
import bezier from 'bezier-easing';
import LiquidGlass from 'liquid-glass-react';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { Button } from './.components/affectui/button';
import { AnimatedCircularProgressBar } from './.components/magicui/animated-circular-progress-bar';
import ClickSpark from './.components/react-bits/ClickSpark';
import { Switch } from './.components/animate-ui/switch';

const ease = bezier(0.21, 0.78, 0.2, 1);

function Handle() {
  const { ref } = useDraggable({ id: 'item' });
  return <button id="handle" ref={ref}>سحب</button>;
}

function SmokeTest() {
  const [value, setValue] = useState(9);
  const [started, setStarted] = useState(false);
  const reduced = Boolean(useReducedMotion());
  return (
    <MotionConfig reducedMotion="user">
      <motion.section id="sample" animate={{ opacity: 1 }} data-reduced={reduced}
        transition={{ duration: reduced ? 0 : 0.2, ease }}>
        <ClickSpark disabled={reduced} className="spark">
          <Button onClick={() => setValue(v => v + 1)}>زيادة الكمية</Button>
        </ClickSpark>
        <NumberFlow id="counter" value={value} locales="ar-SY" />
        <AnimatedCircularProgressBar value={value} gaugePrimaryColor="#10543e" gaugeSecondaryColor="#e9eee5" />
        <Switch aria-label="تبديل" />
        <DragDropProvider onDragStart={() => setStarted(true)}>
          <div data-started={started}><Handle /></div>
        </DragDropProvider>
        <div style={{ position: 'relative', width: 140, height: 65 }}>
          <LiquidGlass><span id="glass">اختبار</span></LiquidGlass>
        </div>
      </motion.section>
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')!).render(<SmokeTest />);
