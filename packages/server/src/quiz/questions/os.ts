import type { QuizQuestion } from "../types.js";

/** 36 operating-systems questions: 12 easy, 12 medium, 12 hard. */
export const OS_QUESTIONS: QuizQuestion[] = [
  // Easy
  {
    id: "os-e-01",
    topic: "os",
    difficulty: "easy",
    prompt: "What do threads in the same process share?",
    options: [
      "The address space",
      "Their register values",
      "Their stacks",
      "Their program counters",
    ],
    answer: 0,
    explanation:
      "Threads share code, data, and open resources but have private registers, stacks, and program counters.",
  },
  {
    id: "os-e-02",
    topic: "os",
    difficulty: "easy",
    prompt: "What is a context switch?",
    options: [
      "Saving one execution context and restoring another",
      "Deleting a process",
      "Allocating a new page",
      "Formatting a disk",
    ],
    answer: 0,
    explanation:
      "The kernel saves registers/state of the running task and loads the state of the next runnable task.",
  },
  {
    id: "os-e-03",
    topic: "os",
    difficulty: "easy",
    prompt: "What can code running in kernel mode do that user-mode code cannot?",
    options: [
      "Execute privileged instructions and access protected hardware",
      "Perform arithmetic",
      "Allocate local variables",
      "Call functions",
    ],
    answer: 0,
    explanation:
      "Privilege levels prevent user code from directly touching page tables, I/O ports, and other protected state.",
  },
  {
    id: "os-e-04",
    topic: "os",
    difficulty: "easy",
    prompt: "What does virtual memory provide to each process?",
    options: [
      "A private address space that can exceed physical RAM",
      "Unlimited physical RAM",
      "A dedicated CPU core",
      "A permanent network address",
    ],
    answer: 0,
    explanation:
      "Virtual addresses are translated to physical frames, enabling isolation, demand paging, and swapping.",
  },
  {
    id: "os-e-05",
    topic: "os",
    difficulty: "easy",
    prompt: "When does a page fault occur?",
    options: [
      "When a referenced page is not currently in physical memory",
      "When a process calls exit",
      "When the CPU cache misses",
      "When a file is deleted",
    ],
    answer: 0,
    explanation:
      "The MMU traps; the kernel loads the page from disk/swap (or handles an invalid access) and retries the instruction.",
  },
  {
    id: "os-e-06",
    topic: "os",
    difficulty: "easy",
    prompt: "What is a mutex used for?",
    options: [
      "Ensuring only one thread enters a critical section at a time",
      "Speeding up disk reads",
      "Compressing memory",
      "Scheduling processes",
    ],
    answer: 0,
    explanation: "A mutex is a lock providing mutual exclusion around shared state.",
  },
  {
    id: "os-e-07",
    topic: "os",
    difficulty: "easy",
    prompt: "Which is one of the four necessary conditions for deadlock?",
    options: ["Circular wait", "Preemption", "Virtual memory", "Demand paging"],
    answer: 0,
    explanation:
      "Deadlock requires mutual exclusion, hold-and-wait, no preemption, and circular wait.",
  },
  {
    id: "os-e-08",
    topic: "os",
    difficulty: "easy",
    prompt: "What does first-come, first-served (FCFS) scheduling do?",
    options: [
      "Runs processes in arrival order",
      "Runs the shortest job first",
      "Gives each process a fixed time slice",
      "Runs the highest priority first",
    ],
    answer: 0,
    explanation:
      "FCFS is non-preemptive and dispatches in arrival order, which can cause convoy effects.",
  },
  {
    id: "os-e-09",
    topic: "os",
    difficulty: "easy",
    prompt: "What is the key mechanism of round-robin scheduling?",
    options: [
      "A fixed time quantum rotated among runnable processes",
      "Always running the longest job",
      "Never preempting a process",
      "Running only one process forever",
    ],
    answer: 0,
    explanation:
      "Each runnable process gets a quantum; if it does not finish, it returns to the tail of the queue.",
  },
  {
    id: "os-e-10",
    topic: "os",
    difficulty: "easy",
    prompt: "What is the main job of a file system?",
    options: [
      "Organize and persist files and directories on storage",
      "Schedule CPU threads",
      "Route network packets",
      "Compile programs",
    ],
    answer: 0,
    explanation:
      "A file system maps names and byte streams to blocks, tracks metadata, and enforces access permissions.",
  },
  {
    id: "os-e-11",
    topic: "os",
    difficulty: "easy",
    prompt: "What is a system call?",
    options: [
      "A controlled entry from user space into the kernel",
      "A function defined entirely in user code",
      "A hardware interrupt",
      "A network API",
    ],
    answer: 0,
    explanation:
      "System calls are the interface for operations like read, write, fork, and open that require kernel privilege.",
  },
  {
    id: "os-e-12",
    topic: "os",
    difficulty: "easy",
    prompt: "Which memory region usually grows and shrinks dynamically during execution?",
    options: ["The heap", "The text segment", "The program counter", "The page table"],
    answer: 0,
    explanation:
      "The heap serves malloc/new allocations and grows/shrinks as objects are allocated and freed.",
  },

  // Medium
  {
    id: "os-m-01",
    topic: "os",
    difficulty: "medium",
    prompt: "What is thrashing?",
    options: [
      "Excessive paging that leaves little time for useful work",
      "A CPU running at 100% on user code",
      "Deleting too many files",
      "A deadlock on a mutex",
    ],
    answer: 0,
    explanation:
      "When the working set exceeds physical memory, processes page constantly and throughput collapses.",
  },
  {
    id: "os-m-02",
    topic: "os",
    difficulty: "medium",
    prompt: "What is Belady's anomaly?",
    options: [
      "FIFO page replacement can fault more with more frames",
      "LRU always faults more than FIFO",
      "Adding RAM always slows a system",
      "Pages can never be swapped",
    ],
    answer: 0,
    explanation:
      "FIFO is not a stack algorithm; increasing the frame count can, counterintuitively, increase page faults.",
  },
  {
    id: "os-m-03",
    topic: "os",
    difficulty: "medium",
    prompt: "Which page does LRU replacement evict?",
    options: [
      "The least recently used page",
      "The most recently used page",
      "The oldest loaded page",
      "A random page",
    ],
    answer: 0,
    explanation:
      "LRU approximates future reuse by assuming a page unused for longest is least likely to be needed soon.",
  },
  {
    id: "os-m-04",
    topic: "os",
    difficulty: "medium",
    prompt: "Why does a bounded producer-consumer buffer need synchronization?",
    options: [
      "Producers and consumers race on the shared count/indices",
      "The buffer is read-only",
      "The CPU cannot do arithmetic",
      "Because it uses a network socket",
    ],
    answer: 0,
    explanation:
      "Without a mutex and condition/semaphore coordination, updates and waits can be lost or corrupted.",
  },
  {
    id: "os-m-05",
    topic: "os",
    difficulty: "medium",
    prompt: "What is a race condition?",
    options: [
      "The result depends on the unpredictable timing of concurrent accesses",
      "A process finishing too early",
      "A disk read error",
      "A scheduling policy",
    ],
    answer: 0,
    explanation:
      "Unsynchronized concurrent access can interleave operations and produce incorrect or inconsistent results.",
  },
  {
    id: "os-m-06",
    topic: "os",
    difficulty: "medium",
    prompt: "What property must a critical-section solution guarantee?",
    options: [
      "Mutual exclusion among competing threads",
      "Faster execution than single-threaded code",
      "No context switches",
      "Unlimited recursion",
    ],
    answer: 0,
    explanation:
      "A correct solution also needs progress (someone gets in) and bounded waiting (no indefinite starvation).",
  },
  {
    id: "os-m-07",
    topic: "os",
    difficulty: "medium",
    prompt: "What is priority inversion?",
    options: [
      "A high-priority task waits while a low-priority task holds a needed lock",
      "The scheduler runs tasks in arrival order",
      "A process lowers its own priority",
      "The CPU runs at a lower clock speed",
    ],
    answer: 0,
    explanation:
      "A medium-priority task can preempt the low-priority lock holder, indirectly blocking the high-priority task; priority inheritance mitigates it.",
  },
  {
    id: "os-m-08",
    topic: "os",
    difficulty: "medium",
    prompt: "Which non-preemptive algorithm minimizes average waiting time for a known batch?",
    options: [
      "Shortest job first (SJF)",
      "First-come, first-served",
      "Round robin",
      "Priority aging",
    ],
    answer: 0,
    explanation:
      "SJF runs the shortest job next, which provably minimizes average waiting time when all jobs are available.",
  },
  {
    id: "os-m-09",
    topic: "os",
    difficulty: "medium",
    prompt: "How does starvation differ from deadlock?",
    options: [
      "Starvation means indefinite postponement; the system can still make progress elsewhere",
      "Starvation is a permanent circular wait",
      "They are the same thing",
      "Deadlock only affects files",
    ],
    answer: 0,
    explanation:
      "Deadlock is a cycle where no member can proceed; starvation is unfair scheduling that may eventually resolve.",
  },
  {
    id: "os-m-10",
    topic: "os",
    difficulty: "medium",
    prompt: "What does copy-on-write optimize after fork()?",
    options: [
      "It shares pages until either process writes, then copies only modified pages",
      "It copies the entire address space immediately",
      "It skips creating a process",
      "It disables virtual memory",
    ],
    answer: 0,
    explanation:
      "COW makes fork cheap for read-only sharing and defers copying to the first write per page.",
  },
  {
    id: "os-m-11",
    topic: "os",
    difficulty: "medium",
    prompt: "What is demand paging?",
    options: [
      "Loading a page into memory only when it is first referenced",
      "Loading all pages at process start",
      "Never loading pages",
      "Writing every page to disk",
    ],
    answer: 0,
    explanation:
      "Pages start unmapped or non-resident; a fault triggers the load, reducing startup I/O and memory use.",
  },
  {
    id: "os-m-12",
    topic: "os",
    difficulty: "medium",
    prompt: "How does interrupt-driven I/O differ from polling?",
    options: [
      "The device signals the CPU when ready instead of the CPU repeatedly checking",
      "Polling is always faster",
      "Interrupts require no hardware",
      "Polling blocks in the kernel",
    ],
    answer: 0,
    explanation:
      "Interrupts free the CPU to do other work; polling burns cycles repeatedly testing status.",
  },

  // Hard
  {
    id: "os-h-01",
    topic: "os",
    difficulty: "hard",
    prompt: "What does the Banker's algorithm determine?",
    options: [
      "Whether granting a resource request keeps the system in a safe state",
      "The fastest scheduling quantum",
      "The page replacement victim",
      "The disk block size",
    ],
    answer: 0,
    explanation:
      "It simulates allocation against declared maximum demands and only grants requests that leave a safe completion order.",
  },
  {
    id: "os-h-02",
    topic: "os",
    difficulty: "hard",
    prompt: "What is the translation lookaside buffer (TLB)?",
    options: [
      "A cache of recent virtual-to-physical page translations",
      "A queue of blocked processes",
      "A disk buffer for file data",
      "A list of open sockets",
    ],
    answer: 0,
    explanation:
      "The TLB avoids walking page tables for every access; a TLB miss costs extra cycles.",
  },
  {
    id: "os-h-03",
    topic: "os",
    difficulty: "hard",
    prompt: "Why do systems use multi-level page tables?",
    options: [
      "To avoid allocating page-table entries for unmapped regions",
      "To make every lookup faster than a TLB",
      "To eliminate page faults",
      "To store file contents",
    ],
    answer: 0,
    explanation:
      "Sparse hierarchies let the kernel allocate only the levels covering mapped address ranges.",
  },
  {
    id: "os-h-04",
    topic: "os",
    difficulty: "hard",
    prompt: "How does an inverted page table differ from a per-process page table?",
    options: [
      "It has one entry per physical frame, not per virtual page",
      "It stores only disk blocks",
      "It never needs a TLB",
      "It is larger than the address space",
    ],
    answer: 0,
    explanation:
      "Inverted tables scale with physical memory; finding a process's mapping may require hashing/searching.",
  },
  {
    id: "os-h-05",
    topic: "os",
    difficulty: "hard",
    prompt: "When is a spinlock preferable to a blocking mutex?",
    options: [
      "For very short critical sections on a multiprocessor",
      "For long I/O-bound critical sections",
      "On a single-core system with no preemption",
      "Whenever the lock is held for seconds",
    ],
    answer: 0,
    explanation:
      "Busy-waiting avoids context-switch overhead only when the expected wait is shorter than a reschedule.",
  },
  {
    id: "os-h-06",
    topic: "os",
    difficulty: "hard",
    prompt: "What does a reader-writer lock allow?",
    options: [
      "Multiple concurrent readers or one exclusive writer",
      "Multiple concurrent writers",
      "No concurrency at all",
      "Readers to write simultaneously",
    ],
    answer: 0,
    explanation:
      "Shared read locks can coexist; a write lock requires exclusivity. Writer starvation is a common tuning concern.",
  },
  {
    id: "os-h-07",
    topic: "os",
    difficulty: "hard",
    prompt: "What does the Linux Completely Fair Scheduler track to decide who runs next?",
    options: [
      "Virtual runtime weighted by task priority",
      "Disk seek distance",
      "Network latency",
      "Page fault count",
    ],
    answer: 0,
    explanation:
      "CFS picks the task with the smallest virtual runtime, approximating fair CPU share with weight-based adjustment.",
  },
  {
    id: "os-h-08",
    topic: "os",
    difficulty: "hard",
    prompt: "How does priority inheritance reduce priority inversion?",
    options: [
      "The lock holder temporarily inherits the waiter's higher priority",
      "It permanently raises all low-priority tasks",
      "It disables preemption",
      "It converts the mutex into a spinlock",
    ],
    answer: 0,
    explanation:
      "Boosting the holder lets it finish the critical section quickly, unblocking the high-priority waiter.",
  },
  {
    id: "os-h-09",
    topic: "os",
    difficulty: "hard",
    prompt: "What is memory-mapped I/O?",
    options: [
      "Device registers or file data accessed through memory addresses",
      "Reading a file with read() only",
      "Writing to a network socket",
      "Allocating stack memory",
    ],
    answer: 0,
    explanation:
      "The CPU uses normal load/store instructions; the address range is routed to the device or mapped file pages.",
  },
  {
    id: "os-h-10",
    topic: "os",
    difficulty: "hard",
    prompt: "In the fork()+exec() pattern, what does exec do?",
    options: [
      "Replaces the process image with a new program",
      "Creates a second process",
      "Waits for a child",
      "Closes all file descriptors",
    ],
    answer: 0,
    explanation:
      "fork duplicates the process; exec loads a new executable into the same process ID.",
  },
  {
    id: "os-h-11",
    topic: "os",
    difficulty: "hard",
    prompt: "What is a zombie process?",
    options: [
      "An exited child whose parent has not yet waited for its status",
      "A process running at priority zero",
      "A process stuck in a deadlock",
      "A process with no page table",
    ],
    answer: 0,
    explanation:
      "The entry remains until wait()/waitpid() reaps it; orphaned processes are reparented and later reaped.",
  },
  {
    id: "os-h-12",
    topic: "os",
    difficulty: "hard",
    prompt: "Which page replacement algorithm is provably optimal but unimplementable in general?",
    options: [
      "Replace the page that will not be used for the longest future time (OPT/Belady)",
      "FIFO",
      "LRU",
      "Clock",
    ],
    answer: 0,
    explanation:
      "OPT needs future knowledge; it serves as a theoretical baseline against which practical algorithms are compared.",
  },
];
