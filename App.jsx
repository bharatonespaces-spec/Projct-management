import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  collection, 
  query, 
  onSnapshot, 
  setDoc, 
  addDoc,
  Timestamp 
} from 'firebase/firestore';
import {
  SquareCheck,
  ClipboardList,
  Clock,
  User,
  Plus,
  ArrowRight,
  ListFilter,
  Users,
  AlertTriangle,
  Loader2
} from 'lucide-react';

// --- Global Variables (Provided by Canvas Environment) ---
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : null;
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

// --- Utility Functions ---

/**
 * Custom hook for state management and Firebase initialization.
 */
const useFirebase = () => {
  const [db, setDb] = useState(null);
  const [auth, setAuth] = useState(null);
  const [userId, setUserId] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);

  useEffect(() => {
    if (!firebaseConfig) {
      console.error("Firebase configuration is missing.");
      return;
    }

    try {
      const app = initializeApp(firebaseConfig);
      const firestore = getFirestore(app);
      const authService = getAuth(app);

      setDb(firestore);
      setAuth(authService);
      
      // 1. Sign In
      const authenticate = async () => {
        try {
          if (initialAuthToken) {
            await signInWithCustomToken(authService, initialAuthToken);
          } else {
            // Fallback to anonymous sign-in if token is not available
            await signInAnonymously(authService);
          }
        } catch (error) {
          console.error("Firebase Authentication failed:", error);
          // Fallback to anonymous sign-in on custom token failure
          if (!authService.currentUser) {
             await signInAnonymously(authService);
          }
        }
      };

      // 2. Set up Auth Listener
      const unsubscribe = onAuthStateChanged(authService, (user) => {
        if (user) {
          setUserId(user.uid);
        } else {
           // User is signed out (or anonymous sign-in failed)
           setUserId(null); 
        }
        setIsAuthReady(true);
      });

      authenticate();
      return () => unsubscribe();

    } catch (e) {
      console.error("Error initializing Firebase:", e);
    }
  }, []);

  return { db, auth, userId, isAuthReady };
};

// --- Task Status Definitions ---
const STATUSES = {
  'todo': { label: 'To Do', color: 'bg-indigo-500', icon: ClipboardList },
  'inProgress': { label: 'In Progress', color: 'bg-yellow-500', icon: Clock },
  'completed': { label: 'Completed', color: 'bg-emerald-500', icon: SquareCheck },
};

/**
 * Custom hook to manage the tasks data.
 */
const useTasks = (db, userId, isAuthReady) => {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isAuthReady || !db || !userId) {
      setLoading(true);
      return;
    }

    setLoading(true);

    // Note: The MVP uses a private collection path per user.
    const tasksCollectionPath = `artifacts/${appId}/users/${userId}/tasks`;
    const tasksQuery = query(collection(db, tasksCollectionPath));

    const unsubscribe = onSnapshot(tasksQuery, (snapshot) => {
      const tasksData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        // Ensure status is correctly set, default to 'todo' if missing
        status: doc.data().status || 'todo', 
        dueDate: doc.data().dueDate?.toDate() || null, // Convert Timestamp back to Date
      }));
      // Sort tasks by creation date (newest first)
      tasksData.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setTasks(tasksData);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching tasks:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [db, userId, isAuthReady]);

  return { tasks, loading };
};

// --- API Functions ---

const updateTaskStatus = async (db, userId, taskId, newStatus) => {
  if (!db || !userId || !taskId) return;
  try {
    const taskDocRef = doc(db, `artifacts/${appId}/users/${userId}/tasks`, taskId);
    await setDoc(taskDocRef, { status: newStatus }, { merge: true });
  } catch (error) {
    console.error("Error updating task status:", error);
  }
};

const addTask = async (db, userId, taskData) => {
  if (!db || !userId) return;
  try {
    const tasksCollectionRef = collection(db, `artifacts/${appId}/users/${userId}/tasks`);
    await addDoc(tasksCollectionRef, {
      ...taskData,
      status: 'todo', // Default status
      assignee: userId, // Self-assigned by default in MVP
      createdAt: Timestamp.now(),
      dueDate: taskData.dueDate ? Timestamp.fromDate(taskData.dueDate) : null,
    });
    return true;
  } catch (error) {
    console.error("Error adding task:", error);
    return false;
  }
};

// --- Components ---

/**
 * High-Level Metric Card for the Dashboard. (Petpooja Style)
 */
const MetricCard = ({ title, value, icon: Icon, color }) => (
  <div className={`flex items-center justify-between p-6 ${color} text-white rounded-xl shadow-lg transition duration-300 hover:shadow-2xl flex-1 min-w-[200px] transform hover:scale-[1.02]`}>
    <div className='flex items-center'>
        <Icon size={32} strokeWidth={2.5} className="mr-4"/>
        <div>
            <p className="text-2xl font-bold">{value}</p>
            <p className="text-sm opacity-80">{title}</p>
        </div>
    </div>
  </div>
);

/**
 * Form for adding a new task.
 */
const TaskCreator = ({ db, userId }) => {
  const [title, setTitle] = useState('');
  const [dueDateStr, setDueDateStr] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !userId) return;
    
    setIsSubmitting(true);

    const taskData = {
      title: title.trim(),
      description: description.trim(),
      dueDate: dueDateStr ? new Date(dueDateStr) : null,
    };

    const success = await addTask(db, userId, taskData);
    
    if (success) {
      setTitle('');
      setDueDateStr('');
      setDescription('');
    }
    setIsSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit} className="p-5 bg-white shadow-xl rounded-xl border border-gray-100 mb-6">
      <h3 className="text-xl font-semibold mb-4 text-gray-800 flex items-center">
        <Plus size={20} className="mr-2 text-indigo-500" /> New Task Quick Capture
      </h3>
      <input
        type="text"
        placeholder="Task Title (e.g., Design homepage wireframes)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full p-3 mb-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
        required
      />
      <textarea
        placeholder="Description..."
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows="2"
        className="w-full p-3 mb-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500"
      />
      <div className='flex justify-between items-center'>
        <input
            type="date"
            value={dueDateStr}
            onChange={(e) => setDueDateStr(e.target.value)}
            className="p-2 border border-gray-300 rounded-lg text-sm text-gray-600"
        />
        <button
          type="submit"
          disabled={!title.trim() || isSubmitting}
          className="px-6 py-2 bg-indigo-600 text-white font-semibold rounded-lg shadow-md hover:bg-indigo-700 transition duration-150 disabled:bg-indigo-300 flex items-center"
        >
          {isSubmitting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Plus size={18} className="mr-1" />
          )}
          {isSubmitting ? 'Adding...' : 'Add Task'}
        </button>
      </div>
    </form>
  );
};

/**
 * Kanban Task Card
 */
const TaskCard = ({ task, onDragStart }) => {
  const isOverdue = task.dueDate && task.dueDate < new Date() && task.status !== 'completed';

  const formatDate = (date) => {
    if (!date) return 'No Due Date';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <div
      className="p-4 bg-white rounded-lg shadow-md mb-3 cursor-grab border border-gray-200 hover:shadow-lg transition duration-200"
      draggable
      onDragStart={(e) => onDragStart(e, task.id)}
    >
      <div className="flex items-center justify-between mb-2">
        <h4 className="font-medium text-gray-800 text-base">{task.title}</h4>
        <div className="w-8 h-8 flex items-center justify-center bg-gray-200 rounded-full text-xs font-semibold text-gray-700">
          <User size={14} />
        </div>
      </div>
      <p className="text-xs text-gray-500 mb-3 line-clamp-2">{task.description || 'No description provided.'}</p>
      
      <div className={`text-xs font-medium px-2 py-0.5 rounded-full inline-flex items-center ${
        isOverdue 
            ? 'bg-red-100 text-red-600 border border-red-300' 
            : task.dueDate 
            ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-600'
      }`}>
        {isOverdue ? <AlertTriangle size={12} className='mr-1' /> : <Clock size={12} className='mr-1' />}
        {formatDate(task.dueDate)}
      </div>
    </div>
  );
};

/**
 * Kanban Column (Board)
 */
const KanbanColumn = ({ status, tasks, onDragStart, onDrop, onDragOver }) => {
  const statusConfig = STATUSES[status];
  
  if (!statusConfig) return null;

  const Icon = statusConfig.icon;

  return (
    <div 
      className="flex-1 min-w-[300px] mx-2 p-4 bg-gray-50 rounded-xl shadow-inner flex flex-col h-full"
      onDragOver={onDragOver}
      onDrop={(e) => onDrop(e, status)}
    >
      <h3 className={`text-lg font-bold mb-4 flex items-center p-2 rounded-lg text-white ${statusConfig.color} shadow-md`}>
        <Icon size={20} className="mr-2" />
        {statusConfig.label} ({tasks.length})
      </h3>
      <div className="flex-1 overflow-y-auto min-h-[100px] space-y-3">
        {tasks.map(task => (
          <TaskCard key={task.id} task={task} onDragStart={onDragStart} />
        ))}
        {/* Placeholder for visual dropping cue */}
        <div className="h-10 border-2 border-dashed border-gray-300 rounded-lg opacity-50 flex items-center justify-center text-sm text-gray-500">
            Drop here
        </div>
      </div>
    </div>
  );
};


/**
 * Main Application Component (The App)
 */
const App = () => {
  const { db, userId, isAuthReady } = useFirebase();
  const { tasks, loading } = useTasks(db, userId, isAuthReady);
  const [filter, setFilter] = useState('all'); // 'all' or 'assigned'

  // --- Task Filtering and Metrics ---
  const filteredTasks = useMemo(() => {
    if (filter === 'assigned') {
      // In MVP, 'assigned' means assigned to the current user (userId)
      return tasks.filter(task => task.assignee === userId);
    }
    return tasks;
  }, [tasks, filter, userId]);


  const tasksByStatus = useMemo(() => {
    return filteredTasks.reduce((acc, task) => {
      acc[task.status] = acc[task.status] || [];
      acc[task.status].push(task);
      return acc;
    }, {});
  }, [filteredTasks]);

  const totalTasks = filteredTasks.length;
  const completedTasks = tasksByStatus['completed']?.length || 0;
  const overdueTasks = filteredTasks.filter(t => t.dueDate && t.dueDate < new Date() && t.status !== 'completed').length;

  // --- Kanban Drag/Drop Logic ---
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('taskId', taskId);
  };

  const handleDrop = async (e, newStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('taskId');
    if (taskId && db && userId) {
      await updateTaskStatus(db, userId, taskId, newStatus);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault(); // Necessary to allow dropping
  };

  // Helper function for filter button styling
  const getFilterButtonClasses = (key) => 
    `px-4 py-2 text-sm font-semibold rounded-full transition duration-150 ${
      filter === key 
        ? 'bg-indigo-600 text-white shadow-md' 
        : 'bg-white text-gray-700 hover:bg-indigo-50 hover:text-indigo-600'
    }`;


  if (!isAuthReady || loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-50">
        <Loader2 className="h-8 w-8 text-indigo-600 animate-spin mr-2" />
        <p className="text-xl font-medium text-indigo-600">Loading Application...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 p-8 font-sans">
      
      {/* --- Header and User Info --- */}
      <header className="mb-8">
        <h1 className="text-4xl font-extrabold text-gray-900 mb-2 flex items-center">
            <ClipboardList size={36} className="text-indigo-600 mr-3" /> 
            Project Management Hub
        </h1>
        <p className="text-sm text-gray-500 flex items-center">
          <User size={14} className="mr-1" />
          User ID (For Sharing): <span className="ml-1 font-mono bg-gray-200 px-2 py-0.5 rounded text-xs">{userId}</span>
        </p>
      </header>
      
      {/* --- Filter Selector (New Addition) --- */}
      <div className="mb-6 flex space-x-3 items-center">
        <h3 className="text-lg font-semibold text-gray-800 flex items-center">
            <ListFilter size={20} className="mr-2 text-indigo-500" /> View Filter:
        </h3>
        <button 
          onClick={() => setFilter('all')} 
          className={getFilterButtonClasses('all')}
        >
          All Tasks
        </button>
        <button 
          onClick={() => setFilter('assigned')} 
          className={getFilterButtonClasses('assigned')}
        >
          My Assigned Tasks
        </button>
      </div>

      {/* --- Phase I: Petpooja-style Dashboard Metrics --- */}
      <section className="flex flex-wrap gap-4 mb-8">
        <MetricCard 
          title={`Total Tasks (${filter === 'assigned' ? 'My View' : 'All'})`}
          value={totalTasks} 
          icon={ListFilter} 
          color="bg-gray-700"
        />
        <MetricCard 
          title="In Progress" 
          value={tasksByStatus['inProgress']?.length || 0} 
          icon={Clock} 
          color="bg-yellow-600"
        />
        <MetricCard 
          title="Completed" 
          value={completedTasks} 
          icon={SquareCheck} 
          color="bg-emerald-600"
        />
        <MetricCard 
          title="Overdue (Critical)" 
          value={overdueTasks} 
          icon={AlertTriangle} 
          color="bg-red-600"
        />
      </section>

      {/* --- Phase I: Task Creation --- */}
      <TaskCreator db={db} userId={userId} />

      {/* --- Phase I: Kanban Board View --- */}
      <section className="mb-8">
        <h2 className="text-2xl font-semibold text-gray-800 mb-6 border-b pb-2 flex items-center">
            <Users size={24} className="mr-2 text-indigo-500" /> 
            Team Workflow (Kanban Board)
        </h2>
        
        <div className="flex flex-col md:flex-row gap-4 h-full">
          {Object.keys(STATUSES).map(status => (
            <KanbanColumn
              key={status}
              status={status}
              // Pass tasks filtered by the current view
              tasks={tasksByStatus[status] || []}
              onDragStart={handleDragStart}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
            />
          ))}
        </div>
      </section>
      
      {/* Simple Instruction for MVP */}
      <footer className="mt-12 text-center text-gray-500 text-sm">
        <p>Phase I MVP | Data persistence enabled via Firebase Firestore.</p>
      </footer>
    </div>
  );
};

export default App;
