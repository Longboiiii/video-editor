
export const withBenchmark = async (label: string, action: () => Promise<void>) => {
  console.log(`%c [BENCHMARK START]: ${label} `, 'background: #2563eb; color: white; font-weight: bold; padding: 2px 4px; border-radius: 4px;');
  
  const startTime = performance.now();

  try {
    await action();
    const endTime = performance.now();
    const duration = ((endTime - startTime) / 1000).toFixed(3);

    console.log(`%c [BENCHMARK ENDED]: ${label} `, 'background: #10b981; color: white; font-weight: bold; padding: 2px 4px; border-radius: 4px;');
    console.log(`Execution time: ${duration} seconds`);
    
    return duration;
  } catch (error) {
    const endTime = performance.now();
    const duration = ((endTime - startTime) / 1000).toFixed(3);
    
    console.error(`%c [BENCHMARK ERROR]: ${label} `, 'background: #ef4444; color: white; font-weight: bold; padding: 2px 4px; border-radius: 4px;');
    console.error(`Error in ${duration} seconds:`, error);
    throw error;
  }
};