"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import AppHeader from "../components/layout/AppHeader";
import AreaPickerModal from "../components/modals/AreaPickerModal";
import ImagePreviewModal from "../components/modals/ImagePreviewModal";
import MediaGallery from "../components/tasks/MediaGallery";

const christmasTheme = true;

async function fetchAuthenticatedPush(
  url: string,
  options: RequestInit
): Promise<Response> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.access_token) {
    throw new Error("Brak aktywnej sesji użytkownika.");
  }

  const headers = new Headers(options.headers);

  headers.set(
    "Authorization",
    `Bearer ${session.access_token}`
  );

  return fetch(url, {
    ...options,
    headers,
  });
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }

  return outputArray;
}

type Task = {
  id: number;
  title: string;
  authorId: string;
  assigneeId: string | null;
  departmentId: number;
  hotel_id: number | null;
  done: boolean;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
  archivedBy: string[];
  area_id: number | null;
  area_ids: number[] | null;
  room_id: number | null;
  batch_id: number | null;
  history_archived_at: string | null;
  history_archived_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
};

type TaskImage = {
  id: number;
  task_id: number;
  image_url: string;
  file_path?: string | null;
  file_type?: string | null;
};

type TaskComment = {
  id: number;
  task_id: number;
  author_id: string;
  message: string;
  created_at: string;
};

type TaskCommentImage = {
  id: number;
  comment_id: number;
  image_url: string;
  file_path: string | null;
  file_type: string | null;
  created_at: string;
};

type Area = {
  id: number;
  hotel_id: number;
  name: string;
};

type Room = {
  id: number;
  hotel_id: number;
  room_number: string;
  area_id: number;
  active: boolean;
  created_at: string;
};

type TaskBatch = {
  id: number;
  author_id: string;
  hotel_id: number;
  department_id: number;
  title: string;
  created_at: string;
  archived_at: string | null;
  archived_by: string | null;
};

type AppError = {
  id: number;
  user_id: string | null;
  hotel_id: number | null;
  department_id: number | null;
  error_type: string;
  message: string;
  details: Record<string, unknown> | null;
  page_path: string | null;
  created_at: string;
};

type Status = "na stanowisku" | "poza stanowiskiem";

type Profile = {
  id: string;
  is_active: boolean;
  name: string;
  surname?: string;
  department_id: number;
  hotel_id: number;
  status: Status;
  role: "pracownik" | "kierownik_hotelu" | "kierownik" | "administrator"| "admin";
  push_token?: string | null;
  current_area_id: number | null;
  current_area_ids: number[] | null;
};

type DirectTaskRecipient = {
  user_id: string;
  name: string;
  surname: string | null;
  hotel_id: number;
  department_id: number;
  confirmed_at: string | null;
};

type DirectTask = {
  id: number;
  title: string;
  author_id: string;
  created_at: string;
  archived_at: string | null;
  recipients: DirectTaskRecipient[];
};

type SectionKey = "otrzymane" | "wysłane" | "archiwum";

type DirectTaskHistory = DirectTask & {
  history_archived_at: string;
  history_archived_by: string;
};

export default function Home() {
  const [selectedTargetType, setSelectedTargetType] = useState<
  "department" | "housekeeping_manager" | "reception_manager" | "selected_workers"
>("department");
  const [selectedDepartment, setSelectedDepartment] = useState(1);
  const [selectedRecipientType, setSelectedRecipientType] = useState<
    "team" | "hotel_manager"
  >("team");
  const [selectedArea, setSelectedArea] = useState<number | null>(null);
  const [selectedAreas, setSelectedAreas] = useState<number[]>([]);
  const [selectedHotel, setSelectedHotel] = useState(1);
  const [filterHotel, setFilterHotel] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [showTaskAreas, setShowTaskAreas] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [openSections, setOpenSections] = useState({
    otrzymane: true,
    wysłane: false,
    archiwum: false,
  });

  const departments = [
    { id: 1, name: "POKOJOWE" },
    { id: 2, name: "KONSERWATORZY" },
    { id: 3, name: "RECEPCJA" },
  ];

  const hotels = [
    { id: 1, name: "Olimp 1" },
    { id: 2, name: "Olimp 2" },
    { id: 3, name: "Olimp 3" },
    { id: 4, name: "Olimp 4" },
  ];

  const [profile, setProfile] = useState<Profile | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [directTasks, setDirectTasks] = useState<DirectTask[]>([]);
  const [confirmingDirectTaskId, setConfirmingDirectTaskId] =
  useState<number | null>(null);
  const [archivingDirectTaskId, setArchivingDirectTaskId] =
  useState<number | null>(null);
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [workerSearch, setWorkerSearch] = useState("");
  const [showWorkerPicker, setShowWorkerPicker] = useState(false);

const [directTasksRefreshKey, setDirectTasksRefreshKey] = useState(0);

const [directHistoryTasks, setDirectHistoryTasks] =
  useState<DirectTaskHistory[]>([]);

useEffect(() => {
  if (
    !profile ||
    !["admin", "administrator"].includes(profile.role)
  ) {
    setDirectHistoryTasks([]);
    return;
  }

  let stopped = false;

  const loadDirectHistory = async () => {
    const { data, error } = await supabase.rpc(
      "get_direct_task_history"
    );

    if (error) {
      console.error(
        "Błąd pobierania archiwum indywidualnego:",
        error
      );
      return;
    }

    if (!stopped) {
      setDirectHistoryTasks(
        (data || []) as DirectTaskHistory[]
      );
    }
  };

  void loadDirectHistory();

  return () => {
    stopped = true;
  };
}, [profile?.id, profile?.role, directTasksRefreshKey]);

useEffect(() => {
  if (!profile?.id) {
    setDirectTasks([]);
    return;
  }

  let stopped = false;
  let inFlight = false;

  const loadDirectTasks = async () => {
    if (stopped || inFlight) return;

    inFlight = true;

    try {
      const { data, error } = await supabase.rpc("get_direct_tasks");

      if (error) {
        console.error("Błąd pobierania zadań indywidualnych:", error);
        return;
      }

      if (!stopped) {
        setDirectTasks((data || []) as DirectTask[]);
      }
    } finally {
      inFlight = false;
    }
  };

  void loadDirectTasks();

  const interval = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void loadDirectTasks();
    }
  }, 20000);

  const handleFocus = () => {
    void loadDirectTasks();
  };

  window.addEventListener("focus", handleFocus);
  window.addEventListener("online", handleFocus);

  return () => {
    stopped = true;
    window.clearInterval(interval);
    window.removeEventListener("focus", handleFocus);
    window.removeEventListener("online", handleFocus);
  };
}, [profile?.id, directTasksRefreshKey]);

  const [taskImages, setTaskImages] = useState<TaskImage[]>([]);
  const [taskComments, setTaskComments] = useState<TaskComment[]>([]);
  const [taskCommentCounts, setTaskCommentCounts] = useState<
  Record<number, number>
>({});
  const [taskCommentImages, setTaskCommentImages] = useState<TaskCommentImage[]>([]);

const commentImagesByCommentId = useMemo(() => {
  const map = new Map<number, TaskCommentImage[]>();

  for (const image of taskCommentImages) {
    const current = map.get(image.comment_id) || [];
    current.push(image);
    map.set(image.comment_id, current);
  }

  return map;
}, [taskCommentImages]);

  const [signedCommentImageUrls, setSignedCommentImageUrls] = useState<Record<number, string>>({});
  const [selectedCommentImages, setSelectedCommentImages] = useState<File[]>([]);
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [appErrors, setAppErrors] = useState<AppError[]>([]);
  const [errorsLoading, setErrorsLoading] = useState(false);
  const [showArchivedErrors, setShowArchivedErrors] = useState(false);
  const [openCommentsTaskId, setOpenCommentsTaskId] = useState<number | null>(
  null,
);

const [commentDraft, setCommentDraft] = useState("");
  const [signedImageUrls, setSignedImageUrls] = useState<
    Record<number, string>
  >({});
  const [thumbnailImageUrls, setThumbnailImageUrls] = useState<
  Record<number, string>
>({});
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

const profilesById = useMemo(
  () => new Map(profiles.map((item) => [item.id, item])),
  [profiles],
);

const areasById = useMemo(
  () => new Map(areas.map((item) => [item.id, item])),
  [areas],
);

const roomsById = useMemo(
  () => new Map(rooms.map((item) => [item.id, item])),
  [rooms],
);

const taskImagesByTaskId = useMemo(() => {
  const map = new Map<number, TaskImage[]>();

  for (const image of taskImages) {
    const current = map.get(image.task_id) || [];
    current.push(image);
    map.set(image.task_id, current);
  }

  return map;
}, [taskImages]);

const taskCommentsByTaskId = useMemo(() => {
  const map = new Map<number, TaskComment[]>();

  for (const comment of taskComments) {
    const current = map.get(comment.task_id) || [];
    current.push(comment);
    map.set(comment.task_id, current);
  }

  return map;
}, [taskComments]);


  const [taskBatches, setTaskBatches] = useState<TaskBatch[]>([]);
  const [openTaskBatchId, setOpenTaskBatchId] = useState<number | null>(null);
  const [bulkRoomInput, setBulkRoomInput] = useState("");
  const [newTask, setNewTask] = useState("");
  const [selectedAttachments, setSelectedAttachments] = useState<File[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const loadedTaskIdsRef = useRef<Set<number>>(new Set());
  const loadedCommentIdsRef = useRef<Set<number>>(new Set());

  const loadedTaskImageTaskIdsRef =
  useRef<Set<number>>(new Set());

  const loadingTaskImageTaskIdsRef =
  useRef<Set<number>>(new Set());

  const [loading, setLoading] = useState(true);
  const [archiveSearch, setArchiveSearch] = useState("");

  const [visibleTaskLimits, setVisibleTaskLimits] = useState<
  Record<string, number>
>({
  received: 30,
  sent: 30,
  archived: 30,
  archivedSent: 30,
  history: 30,
});

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
  loadedTaskIdsRef.current = new Set(
    tasks.map((task) => task.id),
  );
}, [tasks]);

useEffect(() => {
  loadedCommentIdsRef.current = new Set(
    taskComments.map((comment) => comment.id),
  );
}, [taskComments]);

  const getHotelName = (hotelId: number | null) => {
    return hotels.find((h) => h.id === hotelId)?.name || "Brak hotelu";
  };
  const getAreasForHotel = (hotelId: number | null) => {
    if (!hotelId) return [];

    return areas.filter((area) => area.hotel_id === hotelId);
  };

  const getGeneralAreaId = (hotelId: number | null) => {
    return (
      getAreasForHotel(hotelId).find((area) => area.name === "Ogólne")?.id ||
      null
    );
  };

  const getAreaName = (areaId: number | null) => {
  if (!areaId) return "Bez obszaru";

  return areasById.get(areaId)?.name || "Bez obszaru";
};
  const getTaskAreaNames = (task: Task) => {
  const areaIds =
    task.area_ids && task.area_ids.length > 0
      ? task.area_ids
      : task.area_id !== null
        ? [task.area_id]
        : [];

  return areaIds
    .map((areaId) => areasById.get(areaId)?.name)
    .filter(Boolean)
    .join(", ");
};
  const getProfileName = (profileId: string | null) => {
  if (!profileId) return "Nieznany pracownik";

  const user = profilesById.get(profileId);

  if (!user) return "Nieznany pracownik";

  return `${user.name}${user.surname ? " " + user.surname : ""}`;
};

 const getTaskImages = (taskId: number) => {
  return taskImagesByTaskId.get(taskId) || [];
};

const loadTaskImagesForTasks = async (
  taskIds: number[],
  force = false,
) => {
  const idsToLoad = Array.from(
    new Set(taskIds),
  ).filter(
  (taskId) =>
    !loadingTaskImageTaskIdsRef.current.has(taskId) &&
    (
      force ||
      !loadedTaskImageTaskIdsRef.current.has(taskId)
    ),
);

  if (idsToLoad.length === 0) return;

  idsToLoad.forEach((taskId) => {
    loadingTaskImageTaskIdsRef.current.add(taskId);
  });

  const { data, error } = await supabase
    .from("task_images")
    .select("*")
    .in("task_id", idsToLoad);

  if (error) {
    idsToLoad.forEach((taskId) => {
      loadingTaskImageTaskIdsRef.current.delete(taskId);
    });

    console.error(
      "Błąd pobierania zdjęć widocznych zadań:",
      error,
    );

    return;
  }

  const images = (data || []) as TaskImage[];

  idsToLoad.forEach((taskId) => {
    loadingTaskImageTaskIdsRef.current.delete(taskId);
    loadedTaskImageTaskIdsRef.current.add(taskId);
  });

  setTaskImages((prev) => {
    const existingIds = new Set(
      prev.map((image) => image.id),
    );

    const newImages = images.filter(
      (image) => !existingIds.has(image.id),
    );

    if (newImages.length === 0) {
      return prev;
    }

    return [...prev, ...newImages];
  });

  const entries = await Promise.all(
  images.map(async (image) => {
    if (!image.file_path) {
      return {
        id: image.id,
        fullUrl: image.image_url,
        thumbnailUrl: image.image_url,
      };
    }

    const [
      { data: signedData, error: signedError },
      { data: thumbnailData, error: thumbnailError },
    ] = await Promise.all([
      supabase.storage
        .from("task-images")
        .createSignedUrl(
          image.file_path,
          3600,
        ),

      supabase.storage
        .from("task-images")
        .createSignedUrl(
          image.file_path,
          3600,
          {
            transform: {
              width: 320,
              height: 320,
              resize: "cover",
              quality: 75,
            },
          },
        ),
    ]);

    const fullUrl =
      !signedError && signedData?.signedUrl
        ? signedData.signedUrl
        : image.image_url;

    const thumbnailUrl =
      !thumbnailError && thumbnailData?.signedUrl
        ? thumbnailData.signedUrl
        : fullUrl;

    return {
      id: image.id,
      fullUrl,
      thumbnailUrl,
    };
  }),
);

const newSignedUrls = Object.fromEntries(
  entries.map((entry) => [
    entry.id,
    entry.fullUrl,
  ]),
);

const newThumbnailUrls = Object.fromEntries(
  entries.map((entry) => [
    entry.id,
    entry.thumbnailUrl,
  ]),
);

setSignedImageUrls((prev) => ({
  ...prev,
  ...newSignedUrls,
}));

setThumbnailImageUrls((prev) => ({
  ...prev,
  ...newThumbnailUrls,
}));
};

const refreshTaskComments = async (
  taskId?: number,
): Promise<TaskComment[]> => {
  let query = supabase
    .from("task_comments")
    .select("*")
    .order("created_at", { ascending: true });

  if (typeof taskId === "number") {
    query = query.eq("task_id", taskId);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Błąd pobierania wiadomości:", error);
    return [];
  }

  const comments = (data || []) as TaskComment[];

  if (typeof taskId === "number") {
    setTaskComments((prev) => [
      ...prev.filter((comment) => comment.task_id !== taskId),
      ...comments,
    ]);
  } else {
    setTaskComments(comments);
  }

  return comments;
};

const refreshTaskCommentsForTasks = async (
  taskIds: number[],
) => {
  if (taskIds.length === 0) {
    setTaskComments([]);
    return;
  }

  const { data, error } = await supabase
    .from("task_comments")
    .select("*")
    .in("task_id", taskIds)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Błąd pobierania wiadomości:", error);
    return;
  }

  setTaskComments((data || []) as TaskComment[]);
};

const refreshTaskCommentCounts = async (
  taskIds: number[],
) => {
  const uniqueTaskIds = [...new Set(taskIds)];

  if (uniqueTaskIds.length === 0) {
    setTaskCommentCounts({});
    return;
  }

  const counts: Record<number, number> = {};
  const batchSize = 200;

  for (
    let offset = 0;
    offset < uniqueTaskIds.length;
    offset += batchSize
  ) {
    const batch = uniqueTaskIds.slice(
      offset,
      offset + batchSize,
    );

    const { data, error } = await supabase.rpc(
      "get_task_comment_counts",
      {
        p_task_ids: batch,
      },
    );

    if (error) {
      console.error(
        "Błąd pobierania liczników wiadomości:",
        error,
      );

      return;
    }

    for (const row of data || []) {
      counts[Number(row.task_id)] =
        Number(row.comment_count);
    }
  }

  setTaskCommentCounts(counts);
};

const refreshTaskCommentImages = async (commentIds?: number[]) => {
  if (commentIds && commentIds.length === 0) return;

  let query = supabase
    .from("task_comment_images")
    .select("*")
    .order("created_at", { ascending: true });

  if (commentIds) {
    query = query.in("comment_id", commentIds);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Błąd pobierania zdjęć wiadomości:", error);
    return;
  }

  const images = (data || []) as TaskCommentImage[];

  if (commentIds) {
    const commentIdSet = new Set(commentIds);

    setTaskCommentImages((prev) => [
      ...prev.filter(
        (image) => !commentIdSet.has(image.comment_id),
      ),
      ...images,
    ]);
  } else {
    setTaskCommentImages(images);
  }

  const entries = await Promise.all(
    images.map(async (image) => {
      if (!image.file_path) {
        return [image.id, image.image_url] as const;
      }

      const { data: signedData, error: signedError } =
        await supabase.storage
          .from("task-images")
          .createSignedUrl(image.file_path, 3600);

      return [
        image.id,
        !signedError && signedData?.signedUrl
          ? signedData.signedUrl
          : image.image_url,
      ] as const;
    }),
  );

  const newSignedUrls = Object.fromEntries(entries);

  if (commentIds) {
    setSignedCommentImageUrls((prev) => ({
      ...prev,
      ...newSignedUrls,
    }));
  } else {
    setSignedCommentImageUrls(newSignedUrls);
  }
};

const sendTaskComment = async (taskId: number) => {
  if (!profile || isSendingComment) return;

  const message = commentDraft.trim();

  if (!message && selectedCommentImages.length === 0) return;

  const task = tasks.find((t) => t.id === taskId);

  if (!task) return;

  setIsSendingComment(true);

  try {

  const { data, error } = await supabase
    .from("task_comments")
    .insert({
      task_id: taskId,
      author_id: profile.id,
      message,
    })
    .select()
    .single();

  if (error) {
  await logAppError(
    "task_comment_error",
    error.message,
    {
      taskId,
      code: error.code,
      details: error.details,
      hint: error.hint,
    },
  );

  alert("Nie udało się wysłać wiadomości: " + error.message);
  return;
}

const commentImagesToUpload = Array.from(
  new Map(
    selectedCommentImages.map((file) => [
      `${file.name}-${file.size}-${file.lastModified}`,
      file,
    ]),
  ).values(),
);

for (const file of commentImagesToUpload) {
  const fileExt = file.name.split(".").pop() || "jpg";

  const fileName =
    `${data.id}-${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;

  const filePath =
    `task-comments/${data.id}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from("task-images")
    .upload(filePath, file, {
      contentType: file.type,
    });

  if (uploadError) {
    await logAppError(
      "task_comment_image_upload_error",
      uploadError.message,
      {
        taskId,
        commentId: data.id,
        fileName: file.name,
        fileType: file.type,
      },
    );

    console.error("Błąd uploadu zdjęcia wiadomości:", uploadError);
    continue;
  }

  const { data: publicUrlData } = supabase.storage
    .from("task-images")
    .getPublicUrl(filePath);

  const { error: imageInsertError } = await supabase
    .from("task_comment_images")
    .insert({
      comment_id: data.id,
      image_url: publicUrlData.publicUrl,
      file_path: filePath,
      file_type: file.type,
    });

  if (imageInsertError) {
    await logAppError(
      "task_comment_image_record_error",
      imageInsertError.message,
      {
        taskId,
        commentId: data.id,
        fileName: file.name,
        filePath,
        code: imageInsertError.code,
        details: imageInsertError.details,
        hint: imageInsertError.hint,
      },
    );

    console.error(
      "Błąd zapisu zdjęcia wiadomości:",
      imageInsertError,
    );
  }
}

await refreshTaskCommentImages([data.id]);
setSelectedCommentImages([]);

  setTaskComments((prev) => {
    if (prev.some((comment) => comment.id === data.id)) {
      return prev;
    }

    return [...prev, data];
  });

  setCommentDraft("");

 const {
  data: commentPushRecipients,
  error: commentPushRecipientsError,
} = await supabase.rpc(
  "get_comment_push_recipients",
  {
    p_task_id: taskId,
    p_comment_id: data.id,
  },
);

if (commentPushRecipientsError) {
  await logAppError(
    "task_comment_push_error",
    commentPushRecipientsError.message,
    {
      taskId,
      commentId: data.id,
    },
  );

  console.error(
    "Błąd pobierania odbiorców powiadomienia:",
    commentPushRecipientsError,
  );
}

const notificationUserIds: string[] =
  commentPushRecipientsError
    ? []
    : (commentPushRecipients ?? []).map(
        (recipient: { user_id: string }) =>
          recipient.user_id,
      );

  await Promise.allSettled(
  notificationUserIds.map(async (userId) => {
    try {
      const response = await fetchAuthenticatedPush(
  "https://ueqbjgjmalktqwkbwzkm.functions.supabase.co/send-push-v2",
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      userId,
      eventType: "comment",
      taskId,
      commentId: data.id,
    }),
  },
);

      if (!response.ok) {
        const responseText = await response.text();

        await logAppError(
          "task_comment_push_error",
          `Push zwrócił HTTP ${response.status}`,
          {
            taskId,
            recipientUserId: userId,
            status: response.status,
            response: responseText,
          },
        );
      }
    } catch (pushError) {
      await logAppError(
        "task_comment_push_error",
        pushError instanceof Error
          ? pushError.message
          : "Nieznany błąd wysyłania push",
        {
          taskId,
          recipientUserId: userId,
        },
      );
    }
  }),
);
  } finally {
    setIsSendingComment(false);
  }
};

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const playSound = () => {
    const audio = new Audio("/notify.mp3");
    audio.volume = 0.6;
    audio.play().catch(() => {});
  };

  const vibrate = () => {
    if (navigator.vibrate) {
      navigator.vibrate([200, 100, 200]);
    }
  };

  const logAppError = async (
  errorType: string,
  message: string,
  details: Record<string, unknown> | null = null,
) => {
  try {
    const { error } = await supabase.from("app_errors").insert({
      user_id: profile?.id ?? null,
      hotel_id: profile?.hotel_id ?? null,
      department_id: profile?.department_id ?? null,
      error_type: errorType,
      message,
      details,
      page_path:
        typeof window !== "undefined" ? window.location.pathname : null,
    });

    if (error) {
      console.error("Nie udało się zapisać błędu aplikacji:", error);
    }
  } catch (loggingError) {
    console.error("Błąd mechanizmu logowania:", loggingError);
  }
};

const logPerformance = async (
  metricName: string,
  durationMs: number,
  success = true,
  details: Record<string, unknown> = {},
) => {
  try {
    const { error } = await supabase
      .from("app_performance")
      .insert({
        hotel_id: profile?.hotel_id ?? null,
        department_id: profile?.department_id ?? null,
        role: profile?.role ?? null,
        metric_name: metricName,
        duration_ms: Math.max(0, Math.round(durationMs)),
        success,
        details,
      });

    if (error) {
      console.error(
        "Nie udało się zapisać pomiaru wydajności:",
        error,
      );
    }
  } catch (error) {
    console.error(
      "Błąd zapisu pomiaru wydajności:",
      error,
    );
  }
};

  useEffect(() => {
    const load = async () => {
      const startedAt = performance.now();
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        setLoading(false);
        return;
      }

const { data: prof, error: profileError } = await supabase
  .from("profiles")
  .select("*")
  .eq("id", auth.user.id)
  .maybeSingle();

if (profileError) {
  console.error("Błąd pobierania profilu:", profileError);
  alert("Nie udało się pobrać profilu użytkownika.");
  setLoading(false);
  return;
}

if (!prof || prof.is_active !== true) {
  const { error: logoutError } =
    await supabase.auth.signOut({ scope: "local" });

  if (logoutError) {
    console.error("Błąd zakończenia sesji:", logoutError);
  }

  setProfile(null);
  setLoading(false);

  alert("Konto jest nieaktywne lub niedostępne.");
  return;
}

setProfile(prof);

const loadInitialTasks = async () => {
  const allTasks: Task[] = [];
  const pageSize = 500;

  let lastId: number | null = null;

  const isLoadedUserAdmin =
    prof.role === "admin" ||
    prof.role === "administrator";

  const isHotelScopedUser =
    prof.role === "pracownik" ||
    prof.role === "kierownik_hotelu";

  const isLaundryWorker =
    prof.role === "pracownik" &&
    prof.department_id === 4;

  while (true) {
    let tasksQuery = supabase
      .from("tasks")
      .select("*")
      .order("id", { ascending: true })
      .limit(pageSize);

    if (!isLoadedUserAdmin) {
      tasksQuery = tasksQuery.is(
        "history_archived_at",
        null,
      );
    }

    if (isLaundryWorker) {
      tasksQuery = tasksQuery.in(
        "hotel_id",
        [2, 3, 4],
      );
    } else if (isHotelScopedUser) {
      tasksQuery = tasksQuery.eq(
        "hotel_id",
        prof.hotel_id,
      );
    }

    if (lastId !== null) {
      tasksQuery = tasksQuery.gt("id", lastId);
    }

    const { data, error } = await tasksQuery;

    if (error) {
      return { data: null, error };
    }

    const page = (data || []) as Task[];

    if (page.length === 0) break;

    allTasks.push(...page);

    lastId = page[page.length - 1].id;
  }

  return { data: allTasks, error: null };
};

const [
  { data: tasksData, error: tasksError },
  { data: allProfiles },
  { data: allAreas },
] = await Promise.all([
  loadInitialTasks(),
  supabase.from("profiles").select("*"),
  supabase.from("areas").select("*"),
]);

if (tasksError) {
  console.error(
    "Błąd początkowego pobierania zadań:",
    tasksError,
  );

  void logAppError(
    "tasks_initial_load_error",
    tasksError.message,
    {
      code: tasksError.code,
      details: tasksError.details,
      hint: tasksError.hint,
    },
  );
}

setTasks(tasksData || []);
setProfiles(allProfiles || []);
setAreas(allAreas || []);

const durationMs = performance.now() - startedAt;

void logPerformance(
  "app_start_ms",
  durationMs,
  !tasksError,
  {
    taskCount: (tasksData || []).length,
    profileCount: (allProfiles || []).length,
    areaCount: (allAreas || []).length,
    hotelId: prof.hotel_id,
    departmentId: prof.department_id,
    role: prof.role,
  },
);

setLoading(false);

const backgroundLoads = [
 refreshTaskCommentCounts(
  (tasksData || []).map((task) => task.id),
),
];

if (prof?.department_id === 3) {
  backgroundLoads.push(
    refreshRooms(),
    refreshTaskBatches(),
  );
}

void Promise.all(backgroundLoads).catch((error) => {
  console.error("Błąd ładowania danych dodatkowych:", error);
});
    };

    const refreshRooms = async () => {
  const { data, error } = await supabase
    .from("rooms")
    .select("*")
    .eq("active", true)
    .order("room_number", { ascending: true });

  if (error) {
    console.error("Błąd pobierania pokoi:", error);
    return;
  }

  setRooms((data || []) as Room[]);
};

    load();
  }, []);

useEffect(() => {
  if (!profile || loading) return;

  const currentProfile = profile;

  let refreshInFlight = false;
  let refreshQueued = false;
  let disposed = false;

  const isCurrentUserAdmin =
    currentProfile.role === "admin" ||
    currentProfile.role === "administrator";

  const isLaundryWorker =
    currentProfile.role === "pracownik" &&
    currentProfile.department_id === 4;

  const isHotelScopedUser =
    currentProfile.role === "pracownik" ||
    currentProfile.role === "kierownik_hotelu";

  const matchesLocalScope = (task: Task) => {
    if (
      !isCurrentUserAdmin &&
      task.history_archived_at
    ) {
      return false;
    }

    if (isLaundryWorker) {
      return (
        task.hotel_id !== null &&
        [2, 3, 4].includes(task.hotel_id)
      );
    }

    if (isHotelScopedUser) {
      return task.hotel_id === currentProfile.hotel_id;
    }

    return true;
  };

  const refreshTasksFromServer = async () => {
    if (disposed) return;

    if (refreshInFlight) {
      refreshQueued = true;
      return;
    }

    refreshInFlight = true;

    try {
      const allTasks: Task[] = [];
      const pageSize = 500;

      let lastId: number | null = null;

      while (!disposed) {
        let tasksQuery = supabase
          .from("tasks")
          .select("*")
          .order("id", { ascending: true })
          .limit(pageSize);

        if (!isCurrentUserAdmin) {
          tasksQuery = tasksQuery.is(
            "history_archived_at",
            null,
          );
        }

        if (isLaundryWorker) {
          tasksQuery = tasksQuery.in(
            "hotel_id",
            [2, 3, 4],
          );
        } else if (isHotelScopedUser) {
          tasksQuery = tasksQuery.eq(
            "hotel_id",
            currentProfile.hotel_id,
          );
        }

        if (lastId !== null) {
          tasksQuery = tasksQuery.gt("id", lastId);
        }

        const { data, error } = await tasksQuery;

        if (disposed) return;

        if (error) {
          await logAppError(
            "tasks_resume_refresh_error",
            error.message,
            {
              code: error.code,
              details: error.details,
              hint: error.hint,
            },
          );

          return;
        }

        const page = (data || []) as Task[];

        if (page.length === 0) break;

        allTasks.push(...page);

        lastId = page[page.length - 1].id;
      }

      if (!disposed && !refreshQueued) {
        setTasks(allTasks);
      }
    } finally {
      refreshInFlight = false;

      if (refreshQueued && !disposed) {
        refreshQueued = false;
        void refreshTasksFromServer();
      }
    }
  };

  const taskRealtimeConfig =
    isHotelScopedUser && !isLaundryWorker
      ? {
          event: "*" as const,
          schema: "public" as const,
          table: "tasks",
          filter: `hotel_id=eq.${currentProfile.hotel_id}`,
        }
      : {
          event: "*" as const,
          schema: "public" as const,
          table: "tasks",
        };

  const channel = supabase
    .channel("tasks-live")
    .on(
      "postgres_changes",
      taskRealtimeConfig,
      (payload) => {
        if (disposed) return;

        if (refreshInFlight) {
          refreshQueued = true;
        }

        if (payload.eventType === "DELETE") {
          const oldRow = payload.old as Task;

          setTasks((prev) =>
            prev.filter(
              (task) => task.id !== oldRow.id,
            ),
          );

          return;
        }

        const newRow = payload.new as Task;

        if (!matchesLocalScope(newRow)) {
          setTasks((prev) =>
            prev.filter(
              (task) => task.id !== newRow.id,
            ),
          );

          return;
        }

        if (
          payload.eventType === "INSERT" &&
          newRow.assigneeId === currentProfile.id
        ) {
          playSound();
          vibrate();
        }

        setTasks((prev) => {
          const exists = prev.some(
            (task) => task.id === newRow.id,
          );

          if (!exists) {
            return [...prev, newRow];
          }

          return prev.map((task) =>
            task.id === newRow.id ? newRow : task,
          );
        });
      },
    )
    .subscribe((status) => {
      if (disposed) return;

      if (status === "SUBSCRIBED") {
        console.log("Task Realtime: połączono");

        void refreshTasksFromServer();

        return;
      }

      if (
        status === "CHANNEL_ERROR" ||
        status === "TIMED_OUT" ||
        status === "CLOSED"
      ) {
        console.warn(
          "Task Realtime: problem z połączeniem:",
          status,
        );
      }
    });

  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      void refreshTasksFromServer();
    }
  };

  const handleFocus = () => {
    void refreshTasksFromServer();
  };

  const handleOnline = () => {
    void refreshTasksFromServer();
  };

  document.addEventListener(
    "visibilitychange",
    handleVisibilityChange,
  );

  window.addEventListener(
    "focus",
    handleFocus,
  );

  window.addEventListener(
    "online",
    handleOnline,
  );

  const refreshInterval = window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void refreshTasksFromServer();
    }
  }, 60000);

  void refreshTasksFromServer();

  return () => {
    disposed = true;

    window.clearInterval(refreshInterval);

    void supabase.removeChannel(channel);

    document.removeEventListener(
      "visibilitychange",
      handleVisibilityChange,
    );

    window.removeEventListener(
      "focus",
      handleFocus,
    );

    window.removeEventListener(
      "online",
      handleOnline,
    );
  };
}, [profile, loading]);

  const parseRoomNumbers = (input: string) => {
  return Array.from(
    new Set(
      input
        .split(/[\s,;]+/)
        .map((room) => room.trim().toUpperCase())
        .filter(Boolean),
    ),
  );
};

const refreshTaskBatches = async () => {
  const { data, error } = await supabase
    .from("task_batches")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Błąd pobierania paczek zadań:", error);
    return;
  }

  setTaskBatches((data || []) as TaskBatch[]);
};

const bulkRoomNumbers = parseRoomNumbers(bulkRoomInput);

const matchedBulkRooms = rooms.filter((room) => {
  if (!profile) return false;

  return (
    room.hotel_id === profile.hotel_id &&
    bulkRoomNumbers.includes(room.room_number.trim().toUpperCase())
  );
});

const matchedBulkRoomNumbers = new Set(
  matchedBulkRooms.map((room) =>
    room.room_number.trim().toUpperCase(),
  ),
);

const unknownBulkRoomNumbers = bulkRoomNumbers.filter(
  (roomNumber) => !matchedBulkRoomNumbers.has(roomNumber),
);

const bulkRoomAreaSummary = matchedBulkRooms.reduce<Record<number, number>>(
  (summary, room) => {
    summary[room.area_id] = (summary[room.area_id] || 0) + 1;
    return summary;
  },
  {},
);

const taskBatchStatsById = useMemo(() => {
  const map = new Map<
    number,
    {
      total: number;
      completed: number;
      remaining: number;
    }
  >();

  for (const task of tasks) {
    if (task.batch_id === null) continue;

    const stats = map.get(task.batch_id) || {
      total: 0,
      completed: 0,
      remaining: 0,
    };

    stats.total += 1;

    if (task.done) {
      stats.completed += 1;
    }

    stats.remaining =
      stats.total - stats.completed;

    map.set(task.batch_id, stats);
  }

  return map;
}, [tasks]);

const getTaskBatchStats = (batchId: number) => {
  return (
    taskBatchStatsById.get(batchId) || {
      total: 0,
      completed: 0,
      remaining: 0,
    }
  );
};

  useEffect(() => {
  if (!profile) return;

  const saveDailyActivity = async () => {
    const todayWarsaw = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Warsaw",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const { error } = await supabase
      .from("user_activity_daily")
      .upsert(
        {
          user_id: profile.id,
          activity_date: todayWarsaw,
          hotel_id: profile.hotel_id,
          department_id: profile.department_id,
          last_seen_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,activity_date",
        },
      );

    if (error) {
  console.error("Błąd zapisu aktywności:", {
    message: error.message,
    code: error.code,
    details: error.details,
    hint: error.hint,
  });
} else {
  console.log("Aktywność użytkownika zapisana.");
}  
};

  saveDailyActivity();
}, [profile]);

  useEffect(() => {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (!session?.user) {
      setProfile(null);
      setTasks([]);
      setProfiles([]);
      setTaskImages([]);
    }
  });

  return () => {
    subscription.unsubscribe();
  };
}, []);

  useEffect(() => {
  if (!profile) return;

  const taskImagesChannel = supabase
    .channel("task-images-live")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "task_images",
      },
      (payload) => {
        const newImage = payload.new as TaskImage;

        if (!loadedTaskIdsRef.current.has(newImage.task_id)) {
  return;
}

        setTaskImages((prev) => {
          if (prev.some((image) => image.id === newImage.id)) {
            return prev;
          }

          return [...prev, newImage];
        });

        void (async () => {
  if (!newImage.file_path) {
    setSignedImageUrls((prev) => ({
      ...prev,
      [newImage.id]: newImage.image_url,
    }));

    setThumbnailImageUrls((prev) => ({
      ...prev,
      [newImage.id]: newImage.image_url,
    }));

    return;
  }

  const [
    { data: signedData, error: signedError },
    { data: thumbnailData, error: thumbnailError },
  ] = await Promise.all([
    supabase.storage
      .from("task-images")
      .createSignedUrl(
        newImage.file_path,
        3600,
      ),

    supabase.storage
      .from("task-images")
      .createSignedUrl(
        newImage.file_path,
        3600,
        {
          transform: {
            width: 320,
            height: 320,
            resize: "cover",
            quality: 75,
          },
        },
      ),
  ]);

  const fullUrl =
    !signedError && signedData?.signedUrl
      ? signedData.signedUrl
      : newImage.image_url;

  const thumbnailUrl =
    !thumbnailError && thumbnailData?.signedUrl
      ? thumbnailData.signedUrl
      : fullUrl;

  setSignedImageUrls((prev) => ({
    ...prev,
    [newImage.id]: fullUrl,
  }));

  setThumbnailImageUrls((prev) => ({
    ...prev,
    [newImage.id]: thumbnailUrl,
  }));
})();
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(taskImagesChannel);
  };
}, [profile]);

useEffect(() => {
  if (!profile) return;

  const commentsChannel = supabase
    .channel("task-comments-live")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "task_comments",
      },
      (payload) => {
        const newComment = payload.new as TaskComment;

        if (!loadedTaskIdsRef.current.has(newComment.task_id)) {
  return;
}
setTaskCommentCounts((prev) => ({
  ...prev,
  [newComment.task_id]:
    (prev[newComment.task_id] || 0) + 1,
}));

        setTaskComments((prev) => {
          if (prev.some((comment) => comment.id === newComment.id)) {
            return prev;
          }

          return [...prev, newComment];
        });
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(commentsChannel);
  };
}, [profile]);

useEffect(() => {
  if (!profile) return;

  const commentImagesChannel = supabase
    .channel("task-comment-images-live")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "task_comment_images",
      },
      (payload) => {
        const newImage = payload.new as TaskCommentImage;
        if (!loadedCommentIdsRef.current.has(newImage.comment_id)) {
  return;
}

        setTaskCommentImages((prev) => {
          if (prev.some((image) => image.id === newImage.id)) {
            return prev;
          }

          return [...prev, newImage];
        });

        void (async () => {
          if (!newImage.file_path) {
            setSignedCommentImageUrls((prev) => ({
              ...prev,
              [newImage.id]: newImage.image_url,
            }));

            return;
          }

          const { data: signedData, error: signedError } =
            await supabase.storage
              .from("task-images")
              .createSignedUrl(newImage.file_path, 3600);

          setSignedCommentImageUrls((prev) => ({
            ...prev,
            [newImage.id]:
              !signedError && signedData?.signedUrl
                ? signedData.signedUrl
                : newImage.image_url,
          }));
        })();
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(commentImagesChannel);
  };
}, [profile]);

  const signIn = async () => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      alert("Błąd logowania: " + error.message);
      return;
    }

    window.location.reload();
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
  };

  const directReceived = directTasks.filter(
  (t) =>
    !t.archived_at &&
    t.recipients.some(
      (r) =>
        r.user_id === profile?.id &&
        !r.confirmed_at
    )
);

const directSent = directTasks.filter(
  (t) =>
    t.author_id === profile?.id &&
    !t.archived_at
);

const directArchivedReceived = directTasks.filter(
  (t) =>
    t.recipients.some(
      (r) =>
        r.user_id === profile?.id &&
        !!r.confirmed_at
    )
);

const directArchivedSent = directTasks.filter(
  (t) =>
    t.author_id === profile?.id &&
    !!t.archived_at
);

  const isHotelManager = profile?.role === "kierownik_hotelu";
  const isManager = profile?.role === "kierownik";
  const canCreateDirectTasks =
  isManager ||
  (isHotelManager && profile?.department_id === 1);
  const hasRestrictedManagerAccess =
  profile?.role === "pracownik" &&
  [1, 4].includes(profile.department_id);
  const isAdmin = profile?.role === "administrator"|| profile?.role === "admin";

  const allowedWorkerDepartments =
  profile?.department_id === 1
    ? [1, 4]
    : profile?.department_id === 2
      ? [2]
      : profile?.department_id === 3
        ? [2, 3]
        : [];

const availableWorkers = canCreateDirectTasks
  ? profiles
      .filter(
        (p) =>
          p.is_active === true &&
          p.id !== profile?.id &&
          (isManager
            ? allowedWorkerDepartments.includes(p.department_id) &&
              ["pracownik", "kierownik_hotelu", "kierownik"].includes(p.role)
            : p.hotel_id === profile?.hotel_id &&
              p.department_id === 1 &&
              p.role === "pracownik")
      )
      .sort((a, b) =>
        `${a.surname || ""} ${a.name}`.localeCompare(
          `${b.surname || ""} ${b.name}`,
          "pl"
        )
      )
  : [];

const normalizeWorkerSearch = (value: string) =>
  value
    .toLocaleLowerCase("pl-PL")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .trim();

const filteredWorkers = availableWorkers.filter((p) =>
  normalizeWorkerSearch(workerSearch)
    .split(/\s+/)
    .every((word) =>
      normalizeWorkerSearch(
        `${p.name} ${p.surname || ""}`
      ).includes(word)
    )
);

  const loadAppErrors = async (archivedMode?: boolean) => {
  if (!isAdmin) return;

  setErrorsLoading(true);

const archived =
  typeof archivedMode === "boolean"
    ? archivedMode
    : showArchivedErrors;

  let errorsQuery = supabase
  .from("app_errors")
  .select("*")
  .order("created_at", { ascending: false })
  .limit(100);

errorsQuery = archived
  ? errorsQuery.not("archived_at", "is", null)
  : errorsQuery.is("archived_at", null);

const { data, error } = await errorsQuery;

  if (error) {
    console.error("Błąd pobierania app_errors:", error);
    setErrorsLoading(false);
    return;
  }

  setAppErrors((data || []) as AppError[]);
  setErrorsLoading(false);
};

const archiveAppError = async (errorId: number) => {
  const { error } = await supabase
    .from("app_errors")
    .update({
      archived_at: new Date().toISOString(),
    })
    .eq("id", errorId);

  if (error) {
    console.error("Błąd archiwizacji app_error:", error);
    alert("Nie udało się zarchiwizować błędu.");
    return;
  }

  setAppErrors((current) =>
    current.filter((item) => item.id !== errorId),
  );
};

const archiveAllAppErrors = async () => {
  if (appErrors.length === 0) return;

  const { error } = await supabase
    .from("app_errors")
    .update({
      archived_at: new Date().toISOString(),
    })
    .is("archived_at", null);

  if (error) {
    console.error("Błąd archiwizacji wszystkich app_errors:", error);
    alert("Nie udało się zarchiwizować wszystkich błędów.");
    return;
  }

  setAppErrors([]);
};

const addDirectTask = async () => {
  if (isSending || !profile || !canCreateDirectTasks) return;

  const taskText = newTask.trim();
  const recipientIds = [...new Set(selectedWorkerIds)];

  if (
  recipientIds.some(
    (id) => !availableWorkers.some((p) => p.id === id)
  )
) {
  alert("Wybrano pracownika spoza zakresu uprawnień.");
  return;
}

  if (!taskText) {
    alert("Wpisz treść zadania.");
    return;
  }

  if (recipientIds.length === 0) {
    alert("Wybierz przynajmniej jednego pracownika.");
    return;
  }

  if (selectedAttachments.length > 0) {
    alert("Usuń załączniki przed wysłaniem zadania indywidualnego.");
    return;
  }

  setIsSending(true);

  try {
    const { data: directTaskId, error } = await supabase.rpc(
      "create_direct_task",
      {
        p_title: taskText,
        p_user_ids: recipientIds,
      }
    );

    if (error) {
      throw error;
    }

    // Zadanie zostało zapisane w bazie.

    setNewTask("");
    setSelectedWorkerIds([]);
    setWorkerSearch("");
    setShowWorkerPicker(false);
    setSelectedTargetType("department");
    setSelectedRecipientType("team");
    setSelectedArea(null);
    setSelectedAreas([]);
    setShowTaskAreas(false);
    setBulkRoomInput("");
    setShowForm(false);

    setDirectTasksRefreshKey((prev) => prev + 1);

    setOpenSections((prev) => ({
      ...prev,
      wysłane: true,
    }));

    // Powiadomienia wyłącznie do wybranych odbiorców.

    await Promise.allSettled(
      recipientIds.map(async (userId) => {
        try {
          const send = () =>
  fetchAuthenticatedPush(
    "https://ueqbjgjmalktqwkbwzkm.functions.supabase.co/send-push-v2",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId,
        eventType: "direct_task",
        directTaskId,
      }),
    }
  );

          let response: Response;

          try {
            response = await send();
          } catch {
            await new Promise((resolve) =>
              setTimeout(resolve, 1500)
            );

            response = await send();
          }

          if (!response.ok) {
            throw new Error(`Push HTTP ${response.status}`);
          }
        } catch (pushError) {
          await logAppError(
            "task_push_error",
            pushError instanceof Error
              ? pushError.message
              : "Błąd powiadomienia indywidualnego",
            {
              directTaskId,
              recipientUserId: userId,
              taskType: "direct",
            }
          );
        }
      })
    );
  } catch (error) {
    console.error("addDirectTask error:", error);
    alert("Nie udało się wysłać zadania indywidualnego.");
  } finally {
    setIsSending(false);
  }
};

 const addTask = async () => {
  if (selectedTargetType === "selected_workers") {
    await addDirectTask();
    return;
  }
  if (isSending) return;
  if (!newTask.trim() || !profile) return;

  const taskText = newTask.trim();
  const attachmentsToUpload = [...selectedAttachments];
  const startedAt = performance.now();

  setIsSending(true);

  try {
    const targetHotelId =
      isManager || isAdmin ? selectedHotel : profile.hotel_id;

    const isHousekeepingManagerTarget =
      selectedTargetType === "housekeeping_manager";

    const isReceptionManagerTarget =
      selectedTargetType === "reception_manager";  

      if (
  hasRestrictedManagerAccess &&
  isReceptionManagerTarget
) {
  alert("Nie masz uprawnień do wysyłania zadań do tego managera.");
  return;
}

    const isHotelManagerTarget =
      selectedTargetType === "department" &&
      selectedDepartment === 1 &&
      selectedRecipientType === "hotel_manager";

    const isHousekeepingTeamTarget =
      selectedTargetType === "department" &&
      selectedDepartment === 1 &&
      selectedRecipientType === "team";

    const isBulkRoomTask =
      profile.department_id === 3 &&
      isHousekeepingTeamTarget &&
      bulkRoomNumbers.length > 0;

      if (isBulkRoomTask && unknownBulkRoomNumbers.length > 0) {
  alert(
    `Nie można wysłać zadań. Nie znaleziono pokoi: ${unknownBulkRoomNumbers.join(", ")}`,
  );
  return;
}

const housekeepingTargetAreaIds = isBulkRoomTask
  ? Array.from(
      new Set(matchedBulkRooms.map((room) => room.area_id)),
    )
  : selectedAreas;

    const targetDepartment = isHousekeepingManagerTarget
  ? 1
  : isReceptionManagerTarget
    ? 3
    : selectedDepartment;

if (
  targetDepartment === 4 &&
  targetHotelId === 1
) {
  alert("Hotel 1 nie może wysyłać zadań do pralni.");
  return;
}


    if (
  isHousekeepingTeamTarget &&
  !isBulkRoomTask &&
  selectedAreas.length === 0
) {
  alert("Wybierz co najmniej jeden obszar dla zadania pokojowych.");
  return;
}

    const { data: candidates, error: candidatesError } = await supabase
      .from("profiles")
      .select("*")
      .eq("department_id", targetDepartment)
      .eq("is_active", true);

    if (candidatesError) {
      alert("Błąd pobierania pracowników: " + candidatesError.message);
      return;
    }

    const generalAreaId = getGeneralAreaId(targetHotelId);
    const recipientHotelId =
  targetDepartment === 4 ? 4 : targetHotelId;
    const targets = (candidates || []).filter((p: Profile) => {
  if (
  isHousekeepingManagerTarget ||
  isReceptionManagerTarget
) {
  return p.role === "kierownik";
}

  if (isHotelManagerTarget) {
  return (
    p.role === "kierownik_hotelu" &&
    p.hotel_id === targetHotelId
  );
}

 const basicMatch =
  (
    p.role === "pracownik" ||
    (isHousekeepingTeamTarget && p.role === "kierownik_hotelu")
  ) &&
  p.hotel_id === recipientHotelId &&
  p.status === "na stanowisku";

  if (!basicMatch) return false;

  // Dla innych działów wystarczy hotel + status
  if (
  !isHousekeepingTeamTarget ||
  p.role === "kierownik_hotelu"
) {
  return true;
}

  // Zadanie "Ogólne" dostają wszystkie pokojowe
  // będące aktualnie na stanowisku w tym hotelu.
  if (
  generalAreaId !== null &&
  housekeepingTargetAreaIds.includes(generalAreaId)
) {
  return true;
}

  // Zadanie na konkretne piętro dostają tylko osoby,
  // które mają obecnie zaznaczone to piętro.
const recipientAreaIds =
  p.current_area_ids?.length
    ? p.current_area_ids
    : p.current_area_id !== null
      ? [p.current_area_id]
      : [];

return housekeepingTargetAreaIds.some(
  (areaId) => recipientAreaIds.includes(areaId),
);
});

// Managerowie dostają push o każdym nowym zadaniu,
// które pojawia się w ich dziale jako otrzymane
// albo zostało wysłane przez ich dział.
const managerPushTargets = profiles.filter(
  (p: Profile) =>
    p.is_active === true &&
    p.role === "kierownik" &&
    (
      p.department_id !== 2 ||
      [1, 2, 3, 4].includes(targetHotelId)
    ) &&
    (
      p.department_id === targetDepartment ||
      p.department_id === profile.department_id ||

      // Manager pokojowych: POKOJOWE + PRALNIA
      (
        p.department_id === 1 &&
        (
          targetDepartment === 4 ||
          profile.department_id === 4
        )
      ) ||

      // Manager recepcji: RECEPCJA + KONSERWATORZY
      (
        p.department_id === 3 &&
        (
          targetDepartment === 2 ||
          profile.department_id === 2
        )
      )
    ) &&
    p.id !== profile.id,
);
// Łączymy zwykłych odbiorców z managerami
// i usuwamy ewentualne duplikaty.
const pushTargets = Array.from(
  new Map(
    [
      ...targets,
      ...managerPushTargets,
    ].map((p: Profile) => [p.id, p]),
  ).values(),
);

if (
  (
    isHousekeepingManagerTarget ||
    isReceptionManagerTarget ||
    isHotelManagerTarget
  ) &&
  targets.length === 0
) {
  alert(
    isHotelManagerTarget
      ? "Nie znaleziono konta kierowniczki pokojowych dla tego hotelu."
      : isReceptionManagerTarget
        ? "Nie znaleziono konta Managera recepcji."
        : "Nie znaleziono konta Managera pokojowych.",
  );
  return;
}

if (isHotelManagerTarget && targets.length > 1) {
  alert(
    "Znaleziono więcej niż jedną kierowniczkę pokojowych dla tego hotelu. Sprawdź role kont w Supabase.",
  );
  return;
}

    const directAssignee =
  isHousekeepingManagerTarget ||
  isReceptionManagerTarget ||
  isHotelManagerTarget
    ? targets[0]
    : null;

   let batchId: number | null = null;

if (isBulkRoomTask) {
  const { data: batchData, error: batchError } = await supabase
    .from("task_batches")
    .insert({
      author_id: profile.id,
      hotel_id: targetHotelId,
      department_id: targetDepartment,
      title: taskText,
    })
    .select("id")
    .single();

  if (batchError) {
    await logAppError(
      "task_batch_create_error",
      batchError.message,
      {
        hotelId: targetHotelId,
        departmentId: targetDepartment,
        roomCount: matchedBulkRooms.length,
      },
    );

    alert("Nie udało się utworzyć paczki zadań.");
    return;
  }

  batchId = batchData.id;
}

type TaskInsertRow = {
  title: string;
  authorId: string;
  assigneeId: string | null;
  departmentId: number;
  hotel_id: number | null;
  area_id: number | null;
  area_ids: number[];
  room_id: number | null;
  batch_id: number | null;
  done: boolean;
  completedBy: string | null;
  archivedBy: string[];
  createdAt: string;
  completedAt: string | null;
};

const rows: TaskInsertRow[] = isBulkRoomTask
  ? matchedBulkRooms.map((room) => ({
      title: `Pokój ${room.room_number}: ${taskText}`,
      authorId: profile.id,
      assigneeId: null,
      departmentId: targetDepartment,
      hotel_id: targetHotelId,

      area_id: room.area_id,
      area_ids: [room.area_id],

      room_id: room.id,
      batch_id: batchId,

      done: false,
      completedBy: null,
      archivedBy: [],
      createdAt: new Date().toISOString(),
      completedAt: null,
    }))
  : [
      {
        title: taskText,
        authorId: profile.id,
        assigneeId: directAssignee?.id || null,
        departmentId: targetDepartment,
        hotel_id: targetHotelId,

        area_id: isHousekeepingTeamTarget
          ? selectedAreas[0] ?? null
          : null,

        area_ids: isHousekeepingTeamTarget
          ? selectedAreas
          : [],

        room_id: null,
        batch_id: null,

        done: false,
        completedBy: null,
        archivedBy: [],
        createdAt: new Date().toISOString(),
        completedAt: null,
      },
    ];

    const { data, error } = await supabase
      .from("tasks")
      .insert(rows)
      .select();
      const durationMs = performance.now() - startedAt;

    if (error) {
      void logPerformance(
  "task_create_ms",
  durationMs,
  false,
  {
    bulk: isBulkRoomTask,
    taskCount: rows.length,
    hotelId: targetHotelId,
    departmentId: targetDepartment,
    errorCode: error.code,
  },
);
  await logAppError(
    "task_create_error",
    error.message,
    {
      code: error.code,
      details: error.details,
      hint: error.hint,
      selectedHotel,
      selectedDepartment,
      selectedTargetType,
    },
  );

  alert("Błąd zapisu taska: " + error.message);
  return;
}

if (isBulkRoomTask) {
  await refreshTaskBatches();
}

    const createdTask = data?.[0];

// Task jest już zapisany w bazie.
// Od razu zwalniamy interfejs użytkownika.
setNewTask("");
setSelectedAttachments([]);
setSelectedTargetType("department");
setSelectedRecipientType("team");
setSelectedArea(null);
setSelectedAreas([]);
setShowTaskAreas(false);
setBulkRoomInput("");
setBulkRoomInput("");
setShowForm(false);
setIsSending(false);

// Zdjęcia/filmy wysyłamy dalej bez blokowania formularza.
// Zdjęcia/filmy wysyłamy dalej bez blokowania formularza.
// Maksymalnie 3 pliki są wysyłane równolegle.
const uploadPromise = (async () => {
  if (!createdTask || attachmentsToUpload.length === 0) return;

  for (
    let index = 0;
    index < attachmentsToUpload.length;
    index += 3
  ) {
    const attachmentBatch = attachmentsToUpload.slice(
      index,
      index + 3,
    );

    await Promise.all(
      attachmentBatch.map(async (file) => {
        const uploadStartedAt = performance.now();

        const fileExt =
          file.name.split(".").pop() || "bin";

        const fileName =
          `${createdTask.id}-${Date.now()}-${Math.random()}.${fileExt}`;

        const filePath =
          `tasks/${createdTask.id}/${fileName}`;

        const { error: uploadError } =
          await supabase.storage
            .from("task-images")
            .upload(filePath, file, {
              contentType: file.type,
            });

        const uploadDurationMs =
          performance.now() - uploadStartedAt;

        if (uploadError) {
          void logPerformance(
            "attachment_upload_ms",
            uploadDurationMs,
            false,
            {
              taskId: createdTask.id,
              fileSizeBytes: file.size,
              fileType: file.type,
            },
          );

          await logAppError(
            "task_attachment_upload_error",
            uploadError.message,
            {
              taskId: createdTask.id,
              fileName: file.name,
              fileType: file.type,
            },
          );

          console.error(
            "uploadError:",
            uploadError,
          );

          return;
        }

        void logPerformance(
          "attachment_upload_ms",
          uploadDurationMs,
          true,
          {
            taskId: createdTask.id,
            fileSizeBytes: file.size,
            fileType: file.type,
          },
        );

        const { data: publicUrlData } =
          supabase.storage
            .from("task-images")
            .getPublicUrl(filePath);

        const { error: imageInsertError } =
          await supabase
            .from("task_images")
            .insert({
              task_id: createdTask.id,
              image_url:
                publicUrlData.publicUrl,
              file_path: filePath,
              file_type: file.type,
            });

        if (imageInsertError) {
          await logAppError(
            "task_attachment_record_error",
            imageInsertError.message,
            {
              taskId: createdTask.id,
              fileName: file.name,
              fileType: file.type,
              filePath,
              code: imageInsertError.code,
              details:
                imageInsertError.details,
              hint: imageInsertError.hint,
            },
          );

          console.error(
            "task_images insert error:",
            imageInsertError,
          );
        }
      }),
    );
  }

  await loadTaskImagesForTasks(
    [createdTask.id],
    true,
  );
})();

// Czekamy, aż wszystkie załączniki zakończą wysyłanie.
// Dopiero potem wysyłamy powiadomienia push.
await uploadPromise;

// Pushe lecą równolegle do wszystkich odbiorców.

const sendPushWithRetry = async (
  userId: string,
) => {
  const send = () =>
    fetchAuthenticatedPush(
      "https://ueqbjgjmalktqwkbwzkm.functions.supabase.co/send-push-v2",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId,
          eventType: isBulkRoomTask ? "batch" : "task",
          taskId: isBulkRoomTask ? null : (createdTask?.id ?? null),
          batchId: isBulkRoomTask ? batchId : null,
        }),
      },
    );

  try {
    return await send();
  } catch (firstError) {
    console.warn(
      "Pierwsza próba push nie powiodła się. Ponawiam...",
      firstError,
    );

    await new Promise((resolve) =>
      setTimeout(resolve, 1500),
    );

    return await send();
  }
};

const pushPromise = Promise.all(
 pushTargets.map(async (target) => {
    try {
     const response = await sendPushWithRetry(
  target.id,
);

      if (!response.ok) {
        const responseText = await response.text();

        await logAppError(
          "task_push_error",
          `Push zwrócił HTTP ${response.status}`,
          {
            taskId: createdTask?.id ?? null,
            batchId,
            recipientUserId: target.id,
            status: response.status,
            response: responseText,
          },
        );
      }

      return response;
    } catch (pushError) {
      await logAppError(
        "task_push_error",
        pushError instanceof Error
          ? pushError.message
          : "Nieznany błąd wysyłania push",
        {
          taskId: createdTask?.id ?? null,
          batchId,
          recipientUserId: target.id,
        },
      );

      throw pushError;
    }
  }),
);

// Upload i push wykonują się równolegle.
const results = await Promise.allSettled([
  pushPromise,
]);

results.forEach((result) => {
  if (result.status === "rejected") {
    console.error("Błąd operacji w tle:", result.reason);
  }
});

    setNewTask("");
    setSelectedAttachments([]);
    setSelectedTargetType("department");
    setSelectedRecipientType("team");
    setSelectedArea(null);
    setShowForm(false);
  } catch (err) {
    console.error("addTask error:", err);
    alert("Nie udało się wysłać zadania.");
  } finally {
    setIsSending(false);
  }
};

const confirmDirectTask = async (id: number) => {
  if (!profile || confirmingDirectTaskId !== null) return;

  setConfirmingDirectTaskId(id);

  try {
    const { error } = await supabase.rpc(
      "confirm_direct_task",
      {
        p_task_id: id,
      }
    );

    if (error) {
      throw error;
    }

    setDirectTasksRefreshKey((prev) => prev + 1);

  } catch (error) {
    console.error("confirmDirectTask error:", error);
    alert("Nie udało się potwierdzić zadania.");
  } finally {
    setConfirmingDirectTaskId(null);
  }
};

  const canMarkTaskDone = (task: Task): boolean => {
  if (!profile || !profile.is_active) return false;

  if (
    task.done ||
    task.cancelled_at ||
    task.history_archived_at ||
    task.authorId === profile.id ||
    task.archivedBy?.includes(profile.id)
  ) {
    return false;
  }

  if (
    profile.role === "admin" ||
    profile.role === "administrator"
  ) {
    return profile.status === "na stanowisku";
  }

    if (
    task.assigneeId !== null &&
    task.assigneeId !== profile.id
  ) {
    const assignedProfile =
      profilesById.get(task.assigneeId);

    const isSharedManagerTask =
      profile.role === "kierownik" &&
      profile.department_id === task.departmentId &&
      assignedProfile?.role === "kierownik" &&
      assignedProfile.department_id === profile.department_id;

    if (!isSharedManagerTask) {
      return false;
    }
  }

  if (task.hotel_id === null) return false;

  if (profile.role === "kierownik") {
    return (
      task.departmentId === profile.department_id ||
      (
        profile.department_id === 1 &&
        task.departmentId === 4 &&
        [2, 3, 4].includes(task.hotel_id)
      ) ||
      (
        profile.department_id === 3 &&
        task.departmentId === 2
      )
    );
  }

  if (profile.status !== "na stanowisku") {
    return false;
  }

  if (task.departmentId !== profile.department_id) {
    return false;
  }

  if (profile.department_id === 4) {
    return (
      profile.hotel_id === 4 &&
      [2, 3, 4].includes(task.hotel_id)
    );
  }

  if (task.hotel_id !== profile.hotel_id) {
    return false;
  }

  if (
    profile.role === "pracownik" &&
    profile.department_id === 1
  ) {
    const generalAreaId =
      getGeneralAreaId(profile.hotel_id);

    const taskAreaIds = task.area_ids?.length
      ? task.area_ids
      : task.area_id !== null
        ? [task.area_id]
        : [];

    const selectedAreaIds =
      profile.current_area_ids?.length
        ? profile.current_area_ids
        : profile.current_area_id !== null
          ? [profile.current_area_id]
          : [];

    return taskAreaIds.some(
      (areaId) =>
        areaId === generalAreaId ||
        selectedAreaIds.includes(areaId),
    );
  }

  return (
    profile.role === "pracownik" ||
    profile.role === "kierownik_hotelu"
  );
};

const markDone = async (id: number) => {
  if (!profile) return;

  const task = tasks.find((item) => item.id === id);

  if (!task || !canMarkTaskDone(task)) {
    alert("Nie możesz oznaczyć tego zadania jako wykonane.");
    return;
  }

  const startedAt = performance.now();

  const { data, error } = await supabase
    .from("tasks")
    .update({
      done: true,
      completedBy: profile.id,
      completedAt: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("done", false)
    .is("cancelled_at", null)
    .is("history_archived_at", null)
    .select("*")
    .maybeSingle();

  const durationMs = performance.now() - startedAt;

  if (error) {
    void logPerformance(
      "task_done_ms",
      durationMs,
      false,
      {
        taskId: id,
        errorCode: error.code,
      },
    );

    await logAppError(
      "task_complete_error",
      error.message,
      {
        taskId: id,
        code: error.code,
        details: error.details,
        hint: error.hint,
      },
    );

    alert("Nie udało się oznaczyć zadania jako wykonane.");
    return;
  }

  if (!data) {
    const {
      data: currentTask,
      error: refreshError,
    } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!refreshError) {
      if (currentTask) {
        setTasks((prev) =>
          prev.map((item) =>
            item.id === id
              ? (currentTask as Task)
              : item,
          ),
        );
      } else {
        setTasks((prev) =>
          prev.filter((item) => item.id !== id),
        );
      }
    }

    alert(
      currentTask?.done
        ? "Zadanie zostało już wykonane."
        : "Zadanie nie jest już dostępne do wykonania.",
    );

    return;
  }

  setTasks((prev) =>
    prev.map((item) =>
      item.id === id ? (data as Task) : item,
    ),
  );

  void logPerformance(
    "task_done_ms",
    durationMs,
    true,
    {
      taskId: id,
    },
  );
};

const archiveDirectTask = async (id: number) => {
  if (!profile || archivingDirectTaskId !== null) return;

  const task = directTasks.find((t) => t.id === id);

  if (!task || task.author_id !== profile.id) return;

  if (
    task.recipients.length === 0 ||
    task.recipients.some((r) => !r.confirmed_at)
  ) {
    alert("Nie wszyscy pracownicy potwierdzili zadanie.");
    return;
  }

  setArchivingDirectTaskId(id);

  try {
    const { error } = await supabase.rpc(
      "archive_direct_task",
      {
        p_task_id: id,
      }
    );

    if (error) {
      throw error;
    }

    setDirectTasksRefreshKey((prev) => prev + 1);
  } catch (error) {
    console.error("archiveDirectTask error:", error);
    alert("Nie udało się zarchiwizować zadania.");
  } finally {
    setArchivingDirectTaskId(null);
  }
};

  const archiveTask = async (id: number) => {
  const task = tasks.find((t) => t.id === id);

  if (!task || !profile) return;

  if (
    !task.done ||
    task.cancelled_at ||
    task.history_archived_at
  ) {
    alert("To zadanie nie może zostać zarchiwizowane.");
    return;
  }

  const updatedArchivedBy = [
    ...new Set([...(task.archivedBy || []), profile.id]),
  ];

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { data, error } = await supabase
        .from("tasks")
        .update({
          archivedBy: updatedArchivedBy,
        })
        .eq("id", id)
        .eq("done", true)
        .is("cancelled_at", null)
        .is("history_archived_at", null)
        .select("*")
        .maybeSingle();

      if (!error) {
        if (!data || !data.archivedBy?.includes(profile.id)) {
          alert(
            "Zadanie nie jest już dostępne do archiwizacji.",
          );
          return;
        }

        setTasks((prev) =>
          prev.map((item) =>
            item.id === id ? (data as Task) : item,
          ),
        );

        return;
      }

      lastError = error;

      const isNetworkError = error.message
        ?.toLowerCase()
        .includes("failed to fetch");

      if (!isNetworkError || attempt === 2) {
        break;
      }
    } catch (error) {
      lastError = error;

      const message =
        error instanceof Error
          ? error.message
          : String(error);

      const isNetworkError = message
        .toLowerCase()
        .includes("failed to fetch");

      if (!isNetworkError || attempt === 2) {
        break;
      }
    }

    await new Promise((resolve) =>
      setTimeout(resolve, 700),
    );
  }

  const errorMessage =
    lastError instanceof Error
      ? lastError.message
      : typeof lastError === "object" &&
          lastError !== null &&
          "message" in lastError
        ? String(lastError.message)
        : String(lastError || "Nieznany błąd");

  await logAppError(
    "task_archive_error",
    errorMessage,
    {
      taskId: id,
      details: lastError,
    },
  );

  alert(
    "Nie udało się zarchiwizować zadania. Odśwież aplikację i spróbuj ponownie.",
  );
};

const editTaskBatchRooms = async (batchId: number) => {
  if (!profile) return;

  const batch = taskBatches.find(
    (item) => item.id === batchId,
  );

  if (!batch) return;

  if (batch.author_id !== profile.id) {
    alert("Możesz edytować tylko paczkę wysłaną przez siebie.");
    return;
  }

  if (batch.archived_at) {
    alert("Nie można edytować zarchiwizowanej paczki.");
    return;
  }

  const batchTasks = tasks.filter(
    (task) => task.batch_id === batchId,
  );

  if (batchTasks.length === 0) {
    alert("Nie znaleziono zadań należących do tej paczki.");
    return;
  }

  // Obecne numery pokoi w paczce.
  const currentRoomNumbers = batchTasks
    .map((task) => {
      if (task.room_id === null) return null;

      const room = roomsById.get(task.room_id);

      return room?.room_number || null;
    })
    .filter((roomNumber): roomNumber is string => Boolean(roomNumber))
    .sort((a, b) =>
      a.localeCompare(b, "pl", {
        numeric: true,
      }),
    );

  const editedRooms = window.prompt(
    "Edytuj numery pokoi w paczce:",
    currentRoomNumbers.join(", "),
  );

  if (editedRooms === null) return;

  const desiredRoomNumbers =
    parseRoomNumbers(editedRooms);

  if (desiredRoomNumbers.length === 0) {
    alert("Paczka musi zawierać co najmniej jeden pokój.");
    return;
  }

  // Bierzemy tylko aktywne pokoje z hotelu tej paczki.
  const hotelRooms = rooms.filter(
    (room) =>
      room.hotel_id === batch.hotel_id &&
      room.active,
  );

  const hotelRoomsByNumber = new Map(
    hotelRooms.map((room) => [
      room.room_number.trim().toUpperCase(),
      room,
    ]),
  );

  // Sprawdzenie, czy wpisane pokoje istnieją.
  const unknownRoomNumbers =
    desiredRoomNumbers.filter(
      (roomNumber) =>
        !hotelRoomsByNumber.has(roomNumber),
    );

  if (unknownRoomNumbers.length > 0) {
    alert(
      `Nie znaleziono pokoi: ${unknownRoomNumbers.join(", ")}`,
    );
    return;
  }

  const desiredRooms = desiredRoomNumbers
    .map((roomNumber) =>
      hotelRoomsByNumber.get(roomNumber),
    )
    .filter((room): room is Room => Boolean(room));

  const desiredRoomIds = new Set(
    desiredRooms.map((room) => room.id),
  );

  // Nie pozwalamy usunąć pokoju, który został już wykonany.
  const completedRoomsToRemove = batchTasks.filter(
    (task) =>
      task.done &&
      task.room_id !== null &&
      !desiredRoomIds.has(task.room_id),
  );

  if (completedRoomsToRemove.length > 0) {
    const completedRoomNumbers =
      completedRoomsToRemove
        .map((task) => {
          if (task.room_id === null) return null;

          return (
            roomsById.get(task.room_id)
              ?.room_number || null
          );
        })
        .filter(
          (roomNumber): roomNumber is string =>
            Boolean(roomNumber),
        );

    alert(
      `Nie można usunąć wykonanych pokoi: ${completedRoomNumbers.join(", ")}`,
    );
    return;
  }

  const currentTaskRoomIds = new Set(
    batchTasks
      .map((task) => task.room_id)
      .filter((roomId): roomId is number =>
        roomId !== null,
      ),
  );

  // Pokoje dopisane przez użytkownika.
  const roomsToAdd = desiredRooms.filter(
    (room) => !currentTaskRoomIds.has(room.id),
  );

  // Niewykonane pokoje usunięte z listy.
  const tasksToRemove = batchTasks.filter(
    (task) =>
      !task.done &&
      task.room_id !== null &&
      !desiredRoomIds.has(task.room_id),
  );

  if (
    roomsToAdd.length === 0 &&
    tasksToRemove.length === 0
  ) {
    alert("Lista pokoi nie została zmieniona.");
    return;
  }

  let createdTasks: Task[] = [];

  // Najpierw dodajemy nowe pokoje.
  if (roomsToAdd.length > 0) {
    const newTaskRows = roomsToAdd.map(
      (room) => ({
        title: `Pokój ${room.room_number}: ${batch.title}`,
        authorId: batch.author_id,
        assigneeId: null,
        departmentId: batch.department_id,
        hotel_id: batch.hotel_id,

        area_id: room.area_id,
        area_ids: [room.area_id],

        room_id: room.id,
        batch_id: batch.id,

        done: false,
        completedBy: null,
        archivedBy: [],
        createdAt: new Date().toISOString(),
        completedAt: null,
      }),
    );

    const {
      data: addedTasks,
      error: addError,
    } = await supabase
      .from("tasks")
      .insert(newTaskRows)
      .select();

    if (addError) {
      await logAppError(
        "task_batch_room_add_error",
        addError.message,
        {
          batchId,
          code: addError.code,
          details: addError.details,
          hint: addError.hint,
        },
      );

      alert(
        "Nie udało się dodać nowych pokoi do paczki.",
      );
      return;
    }

    createdTasks = (addedTasks || []) as Task[];
  }

  // Następnie odłączamy błędnie wpisane,
  // ale jeszcze niewykonane pokoje.
  if (tasksToRemove.length > 0) {
    const removedTaskIds = tasksToRemove.map(
      (task) => task.id,
    );

    const cancelledAt =
      new Date().toISOString();

    const { error: removeError } =
      await supabase
        .from("tasks")
        .update({
          cancelled_at: cancelledAt,
          cancelled_by: profile.id,
          batch_id: null,
        })
        .in("id", removedTaskIds)
        .eq("done", false);

    if (removeError) {
      await logAppError(
        "task_batch_room_remove_error",
        removeError.message,
        {
          batchId,
          taskIds: removedTaskIds,
          code: removeError.code,
          details: removeError.details,
          hint: removeError.hint,
        },
      );

      // Jeżeli wcześniej dodaliśmy nowe pokoje,
      // wycofujemy je również, aby nie zostawić
      // częściowo zmienionej paczki.
      if (createdTasks.length > 0) {
        await supabase
          .from("tasks")
          .update({
            cancelled_at: new Date().toISOString(),
            cancelled_by: profile.id,
            batch_id: null,
          })
          .in(
            "id",
            createdTasks.map((task) => task.id),
          );
      }

      alert(
        "Nie udało się usunąć błędnych pokoi z paczki.",
      );
      return;
    }

    setTasks((prev) =>
      prev.map((task) =>
        removedTaskIds.includes(task.id)
          ? {
              ...task,
              cancelled_at: cancelledAt,
              cancelled_by: profile.id,
              batch_id: null,
            }
          : task,
      ),
    );
  }

  // Dodajemy nowo utworzone taski do lokalnego stanu.
  if (createdTasks.length > 0) {
    setTasks((prev) => {
      const existingIds = new Set(
        prev.map((task) => task.id),
      );

      const newTasks = createdTasks.filter(
        (task) => !existingIds.has(task.id),
      );

      return [...prev, ...newTasks];
    });
  }

  alert(
    `Zaktualizowano paczkę.\nDodano: ${roomsToAdd.length}\nUsunięto: ${tasksToRemove.length}`,
  );
};

const archiveTaskBatch = async (batchId: number) => {
  if (!profile) return;

  const batch = taskBatches.find(
    (item) => item.id === batchId,
  );

  if (!batch) return;

  const stats = getTaskBatchStats(batchId);

  if (stats.total === 0 || stats.completed < stats.total) {
    alert("Nie można zarchiwizować paczki, dopóki wszystkie pokoje nie zostaną wykonane.");
    return;
  }

  const { error } = await supabase
    .from("task_batches")
    .update({
      archived_at: new Date().toISOString(),
      archived_by: profile.id,
    })
    .eq("id", batchId);

  if (error) {
    await logAppError(
      "task_batch_archive_error",
      error.message,
      {
        batchId,
        code: error.code,
        details: error.details,
        hint: error.hint,
      },
    );

    alert("Nie udało się zarchiwizować paczki.");
    return;
  }

  await refreshTaskBatches();
};

const editTask = async (id: number) => {
  if (!profile) return;

  const task = tasks.find((t) => t.id === id);

  if (!task) return;

  if (task.authorId !== profile.id) {
    alert("Możesz edytować tylko zadanie wysłane przez siebie.");
    return;
  }

  if (task.done) {
    alert("Nie można edytować zadania, które zostało już wykonane.");
    return;
  }

  if (task.cancelled_at) {
    alert("Nie można edytować wycofanego zadania.");
    return;
  }

  const editedTitle = window.prompt(
    "Edytuj treść zadania:",
    task.title,
  );

  if (editedTitle === null) return;

  const newTitle = editedTitle.trim();

  if (!newTitle) {
    alert("Treść zadania nie może być pusta.");
    return;
  }

  if (newTitle === task.title) return;

  const { error } = await supabase
    .from("tasks")
    .update({
      title: newTitle,
    })
    .eq("id", id)
    .eq("authorId", profile.id)
    .eq("done", false);

  if (error) {
    await logAppError(
      "task_edit_error",
      error.message,
      {
        taskId: id,
        code: error.code,
        details: error.details,
        hint: error.hint,
      },
    );

    alert("Nie udało się edytować zadania.");
    return;
  }

  setTasks((prev) =>
    prev.map((item) =>
      item.id === id
        ? {
            ...item,
            title: newTitle,
          }
        : item,
    ),
  );
};

  const cancelTask = async (id: number) => {
  if (!profile) return;

  const task = tasks.find((t) => t.id === id);

  if (!task) return;

  if (task.authorId !== profile.id) {
    alert("Możesz wycofać tylko zadanie wysłane przez siebie.");
    return;
  }

  if (task.done) {
    alert("Nie można wycofać zadania, które zostało już wykonane.");
    return;
  }

  const confirmed = window.confirm(
    "Czy na pewno chcesz wycofać to zadanie? Odbiorcy przestaną je widzieć.",
  );

  if (!confirmed) return;

  const cancelledAt = new Date().toISOString();

  const { error } = await supabase
    .from("tasks")
    .update({
      cancelled_at: cancelledAt,
      cancelled_by: profile.id,
    })
    .eq("id", id)
    .eq("authorId", profile.id)
    .eq("done", false);

  if (error) {
  await logAppError(
    "task_cancel_error",
    error.message,
    {
      taskId: id,
      code: error.code,
      details: error.details,
      hint: error.hint,
    },
  );

  alert("Nie udało się wycofać zadania: " + error.message);
  return;
}

  setTasks((prev) =>
    prev.map((t) =>
      t.id === id
        ? {
            ...t,
            cancelled_at: cancelledAt,
            cancelled_by: profile.id,
          }
        : t,
    ),
  );
};

  const archivePreviousMonths = async () => {
  if (!profile || !isAdmin) return;

  const confirmed = window.confirm(
    "Przenieść wszystkie wykonane zadania ze starszych miesięcy do archiwum historycznego?",
  );

  if (!confirmed) return;

  const now = new Date();

  const startOfCurrentMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
    0,
    0,
    0,
    0,
  );

  const archivedAt = new Date().toISOString();

  const { data, error } = await supabase
    .from("tasks")
    .update({
      history_archived_at: archivedAt,
      history_archived_by: profile.id,
    })
    .eq("done", true)
    .is("history_archived_at", null)
    .not("completedAt", "is", null)
    .lt("completedAt", startOfCurrentMonth.toISOString())
    .select("id");

  if (error) {
  await logAppError(
    "history_archive_error",
    error.message,
    {
      code: error.code,
      details: error.details,
      hint: error.hint,
    },
  );

  alert("Błąd archiwizacji historycznej: " + error.message);
  return;
}

  const archivedIds = new Set((data || []).map((task) => task.id));

  setTasks((prev) =>
    prev.map((task) =>
      archivedIds.has(task.id)
        ? {
            ...task,
            history_archived_at: archivedAt,
            history_archived_by: profile.id,
          }
        : task,
    ),
  );

    const {
    data: directArchivedCount,
    error: directArchiveError,
  } = await supabase.rpc("archive_old_direct_tasks");

  setDirectTasksRefreshKey((prev) => prev + 1);

  if (directArchiveError) {
    await logAppError(
      "history_archive_error",
      directArchiveError.message,
      {
        taskType: "direct",
      }
    );

    alert(
      `Przeniesiono zwykłe zadania: ${data?.length || 0}.\n` +
      "Nie udało się przenieść zadań indywidualnych."
    );

    return;
  }

  alert(
    `Przeniesiono do archiwum historycznego:\n\n` +
    `Zwykłe zadania: ${data?.length || 0}\n` +
    `Zadania indywidualne: ${directArchivedCount || 0}`
  );
};

  const toggleStatus = async () => {
  if (!profile) return;

  const newStatus: Status =
    profile.status === "na stanowisku"
      ? "poza stanowiskiem"
      : "na stanowisku";

  const { error } = await supabase
    .from("profiles")
    .update({
      status: newStatus,
    })
    .eq("id", profile.id);

  if (error) {
    await logAppError(
      "profile_status_error",
      error.message,
      {
        requestedStatus: newStatus,
        code: error.code,
        details: error.details,
        hint: error.hint,
      },
    );

    alert("Nie udało się zmienić statusu.");
    return;
  }

  setProfile({
    ...profile,
    status: newStatus,
  });
};
const webPushRegistrationInFlight = useRef(false);

const enablePush = async () => {

  if (webPushRegistrationInFlight.current) return;

  webPushRegistrationInFlight.current = true;

  try {
    if (!("serviceWorker" in navigator)) {
      alert("Ta przeglądarka nie obsługuje Service Workera");
      return;
    }

    if (!("PushManager" in window)) {
      alert("Ta przeglądarka nie obsługuje powiadomień push");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      alert("Brak zgody na powiadomienia");
      return;
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.user) {
      alert("Sesja wygasła. Zaloguj się ponownie.");
      return;
    }

    const userId = session.user.id;

    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

    if (!publicKey) {
      alert("Brak NEXT_PUBLIC_VAPID_PUBLIC_KEY");
      return;
    }

    await navigator.serviceWorker.register("/sw.js");

    const registration = await navigator.serviceWorker.ready;

    const oldSubscription =
      await registration.pushManager.getSubscription();

    if (oldSubscription) {
      const { data: existing, error: lookupError } = await supabase
        .from("push_subscriptions")
        .select("id")
        .eq("user_id", userId)
        .eq("subscription->>endpoint", oldSubscription.endpoint)
        .limit(1)
        .maybeSingle();

      if (lookupError) throw lookupError;

      if (existing) {
        alert("Powiadomienia są już aktywne 🔔");
        return;
      }

      // Nie wykorzystujemy subskrypcji,
      // która nie jest przypisana do aktualnego konta.
      await oldSubscription.unsubscribe();

      const remaining =
        await registration.pushManager.getSubscription();

      if (remaining) {
        throw new Error(
          "Nie udało się usunąć poprzedniej subskrypcji."
        );
      }
    }

    const subscription =
      await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey:
          urlBase64ToUint8Array(publicKey),
      });

    const {
      data: { session: currentSession },
    } = await supabase.auth.getSession();

    if (currentSession?.user.id !== userId) {
      alert("Konto zostało zmienione. Spróbuj ponownie.");
      return;
    }

    const { error } = await supabase
      .from("push_subscriptions")
      .insert({
        user_id: userId,
        subscription: subscription.toJSON(),
      });

   if (error) {
  if (error.code === "23505") {
    const { data: existing, error: lookupError } =
      await supabase
        .from("push_subscriptions")
        .select("id")
        .eq("user_id", userId)
        .eq("subscription->>endpoint", subscription.endpoint)
        .limit(1)
        .maybeSingle();

    if (lookupError) throw lookupError;

    if (existing) {
      alert("Powiadomienia są już aktywne 🔔");
      return;
    }
  }

  throw error;
}

alert("Powiadomienia aktywne 🔔");

  } catch (err) {
    console.error("enablePush error:", err);
    alert("Nie udało się aktywować powiadomień.");
  } finally {
    webPushRegistrationInFlight.current = false;
  }
};

 const received = useMemo(() => tasks.filter((t) => {
  if (!profile) return false;
  if (t.history_archived_at) return false;
  if (t.cancelled_at) return false;

  if (
    profile.role === "kierownik" &&
    profile.department_id === 2 &&
    (
      t.hotel_id === null ||
      ![1, 2, 3, 4].includes(t.hotel_id)
    )
  ) {
    return false;
  }

  const notArchived =
    !t.archivedBy?.includes(profile.id);

  const notAuthor =
    t.authorId !== profile.id;

  if (isAdmin) {
    return (
      notAuthor &&
      notArchived &&
      profile.status === "na stanowisku" &&
      !t.done &&
      (filterHotel === 0 || t.hotel_id === filterHotel)
    );
  }

  // Managerowie dzialow

  if (isManager) {
    const managerDepartmentMatches =
      t.departmentId === profile.department_id ||

      (
        profile.department_id === 1 &&
        t.departmentId === 4 &&
        t.hotel_id !== null &&
        [2, 3, 4].includes(t.hotel_id)
      ) ||

      (
        profile.department_id === 3 &&
        t.departmentId === 2
      );

    return (
      managerDepartmentMatches &&
      (filterHotel === 0 || t.hotel_id === filterHotel) &&
      notAuthor &&
      notArchived &&
      !t.done
    );
  }

  // Kierowniczki widza wszystkie pietra
  // swojego hotelu

  if (isHotelManager) {
  const archivedByAnyone =
    t.done && (t.archivedBy?.length ?? 0) > 0;

  return (
    t.hotel_id === profile.hotel_id &&
    t.departmentId === profile.department_id &&
    (
      t.assigneeId === null ||
      t.assigneeId === profile.id
    ) &&
    profile.status === "na stanowisku" &&
    notAuthor &&
    notArchived &&
    !archivedByAnyone
  );
}

  // Zwykli pracownicy

  const generalAreaId =
    getGeneralAreaId(profile.hotel_id);

  const taskAreaIds =
    t.area_ids?.length
      ? t.area_ids
      : t.area_id !== null
        ? [t.area_id]
        : [];

  const selectedAreaIds =
    profile.current_area_ids?.length
      ? profile.current_area_ids
      : profile.current_area_id !== null
        ? [profile.current_area_id]
        : [];

  const areaMatches =
    profile.department_id !== 1 ||
    taskAreaIds.some(
      (areaId) =>
        areaId === generalAreaId ||
        selectedAreaIds.includes(areaId),
    );

  const addressedToMe =
    t.assigneeId === null ||
    t.assigneeId === profile.id;

  const hotelMatches =
    profile.department_id === 4
      ? (
          profile.hotel_id === 4 &&
          t.hotel_id !== null &&
          [2, 3, 4].includes(t.hotel_id)
        )
      : t.hotel_id === profile.hotel_id;

  return (
    hotelMatches &&
    t.departmentId === profile.department_id &&
    addressedToMe &&
    areaMatches &&
    notAuthor &&
    profile.status === "na stanowisku" &&
    notArchived
  );

}).sort((a, b) => b.id - a.id), [
  tasks,
  profile,
  isAdmin,
  isManager,
  isHotelManager,
  filterHotel,
  areas,
]);

  const sent = useMemo(() => tasks.filter((t) => {
   if (!profile) return false;
    if (t.history_archived_at) return false;

    if (
      profile.role === "kierownik" &&
      profile.department_id === 2 &&
      (t.hotel_id === null ||
        ![1, 2, 3, 4].includes(t.hotel_id))
    ) {
      return false;
    }
    if (t.cancelled_at) return false;

    const notArchived = !t.archivedBy?.includes(profile.id);

    const authorProfile = profilesById.get(t.authorId);

    if (isAdmin) {
  const archivedByAnyone =
    (t.archivedBy?.length ?? 0) > 0;

  return !archivedByAnyone;
}

 if (isManager) {
  const managerAuthorDepartmentMatches =
    profile.department_id === 1
      ? (
          authorProfile?.department_id === 1 ||
          authorProfile?.department_id === 4
        )
      : profile.department_id === 3
        ? (
            authorProfile?.department_id === 3 ||
            authorProfile?.department_id === 2
          )
        : authorProfile?.department_id === profile.department_id;

  return (
    (
      t.authorId === profile.id ||
      managerAuthorDepartmentMatches
    ) &&
    (filterHotel === 0 || t.hotel_id === filterHotel) &&
    notArchived &&
(profile.department_id !== 3 || !t.done)
  );
}


    if (isHotelManager) {
  return (
    authorProfile?.hotel_id === profile.hotel_id &&
    authorProfile?.department_id === profile.department_id &&
    notArchived &&
    !t.done
  );
}

 if (
  (profile.department_id === 2 ||
    profile.department_id === 4) &&
  profile.role === "pracownik"
) {
  return (
    authorProfile?.department_id ===
      profile.department_id &&
    authorProfile?.hotel_id ===
      profile.hotel_id &&
    t.hotel_id === profile.hotel_id &&
    notArchived
  );
}

if (
  profile.department_id === 3 &&
  profile.role === "pracownik"
) {
  return (
    authorProfile?.department_id === 3 &&
    authorProfile?.hotel_id === profile.hotel_id &&
    t.hotel_id === profile.hotel_id &&
    notArchived &&
    !t.done
  );
}

return t.authorId === profile.id && notArchived;
 }).sort((a, b) => b.id - a.id), [
  tasks,
  profile,
  isAdmin,
  isManager,
  isHotelManager,
  filterHotel,
  profilesById,
]);

  const sentRegularTasks =
  profile?.department_id === 3
    ? sent.filter((task) => task.batch_id === null)
    : sent;

    const sentRegularTasksForDisplay = isAdmin
  ? [...sentRegularTasks].sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime();
      const dateB = new Date(b.createdAt).getTime();

      return dateB - dateA;
    })
  : sentRegularTasks;

const allSentTaskBatches = useMemo(() => {
  if (profile?.department_id !== 3) {
    return [];
  }

  return taskBatches.filter((batch) => {
    const authorProfile =
      profilesById.get(batch.author_id);

    if (profile.role === "kierownik") {
      return (
        authorProfile?.department_id === 3 &&
        (filterHotel === 0 ||
          batch.hotel_id === filterHotel)
      );
    }

    return (
      authorProfile?.department_id === 3 &&
      batch.hotel_id === profile.hotel_id
    );
  });
}, [
  taskBatches,
  profile,
  profilesById,
  filterHotel,
]);

const sentTaskBatches = useMemo(() => {
  return allSentTaskBatches.filter((batch) => {
    const stats = taskBatchStatsById.get(batch.id) || {
      total: 0,
      completed: 0,
      remaining: 0,
    };

    const isCompleted =
      stats.total > 0 &&
      stats.remaining === 0;

    return batch.archived_at === null && !isCompleted;
  });
}, [allSentTaskBatches, taskBatchStatsById]);

const sentTaskBatchesForDisplay = isAdmin
  ? [...sentTaskBatches].sort((a, b) => {
      const dateA = new Date(a.created_at).getTime();
      const dateB = new Date(b.created_at).getTime();

      return dateB - dateA;
    })
  : sentTaskBatches;

const archivedTaskBatches = useMemo(() => {
  return allSentTaskBatches.filter((batch) => {
    const stats = taskBatchStatsById.get(batch.id) || {
      total: 0,
      completed: 0,
      remaining: 0,
    };

    const isCompleted =
      stats.total > 0 &&
      stats.remaining === 0;

    return batch.archived_at !== null || isCompleted;
  });
}, [allSentTaskBatches, taskBatchStatsById]);

const sentTaskIds = useMemo(
  () => new Set(sent.map((task) => task.id)),
  [sent]
);

  const archivedReceived = useMemo(() => tasks.filter((t) => {
  if (!profile) return false;
  if (t.history_archived_at) return false;
  if (t.cancelled_at) return false;
  if (!t.done) return false;

  if (
    profile.role === "kierownik" &&
    profile.department_id === 2 &&
    (
      t.hotel_id === null ||
      ![1, 2, 3, 4].includes(t.hotel_id)
    )
  ) {
    return false;
  }

  if (isAdmin) {
    return (t.archivedBy?.length ?? 0) > 0;
  }

  // Managerowie dzialow

  if (isManager) {
    const managerDepartmentMatches =
      t.departmentId === profile.department_id ||

      (
        profile.department_id === 1 &&
        t.departmentId === 4 &&
        t.hotel_id !== null &&
        [2, 3, 4].includes(t.hotel_id)
      ) ||

      (
        profile.department_id === 3 &&
        t.departmentId === 2
      );

    return (
  managerDepartmentMatches &&
  (filterHotel === 0 || t.hotel_id === filterHotel) &&
  !sentTaskIds.has(t.id)
);
  }

  // Kierowniczki pokojowych

  if (isHotelManager) {
    return (
      t.hotel_id === profile.hotel_id &&
      t.departmentId === profile.department_id &&
      t.authorId !== profile.id &&
      (
        t.assigneeId === null ||
        t.assigneeId === profile.id
      ) &&
      (t.archivedBy?.length ?? 0) > 0
    );
  }

  // Zwykli pracownicy

  const addressedToMe =
    t.assigneeId === null ||
    t.assigneeId === profile.id;

  const hotelMatches =
    profile.department_id === 4
      ? (
          profile.hotel_id === 4 &&
          t.hotel_id !== null &&
          [2, 3, 4].includes(t.hotel_id)
        )
      : t.hotel_id === profile.hotel_id;

  return (
    hotelMatches &&
    t.departmentId === profile.department_id &&
    addressedToMe &&
    t.archivedBy?.includes(profile.id)
  );

}).sort((a, b) => {
  const dateA = new Date(
    a.completedAt || a.createdAt
  ).getTime();

  const dateB = new Date(
    b.completedAt || b.createdAt
  ).getTime();

  return dateB - dateA;

}), [
  tasks,
  profile,
  isAdmin,
  isManager,
  isHotelManager,
  filterHotel,
  sentTaskIds,
]);
  const archivedSent = useMemo(() => tasks.filter((t) => {
    if (!profile) return false;
    if (t.history_archived_at) return false;

    if (
      profile.role === "kierownik" &&
      profile.department_id === 2 &&
      (t.hotel_id === null ||
        ![1, 2, 3, 4].includes(t.hotel_id))
    ) {
      return false;
    }

    const authorProfile = profilesById.get(t.authorId);

    if (isAdmin) {
  return (
    t.done &&
    (t.archivedBy?.length ?? 0) > 0
  );
}

    if (isManager) {
  const managerAuthorDepartmentMatches =
    profile.department_id === 1
      ? (
          authorProfile?.department_id === 1 ||
          authorProfile?.department_id === 4
        )
      : profile.department_id === 3
        ? (
            authorProfile?.department_id === 3 ||
            authorProfile?.department_id === 2
          )
        : authorProfile?.department_id === profile.department_id;

 return (
  managerAuthorDepartmentMatches &&
  (filterHotel === 0 || t.hotel_id === filterHotel) &&
  !t.cancelled_at &&
  t.done &&
  (
    profile.department_id === 3 ||
    t.archivedBy?.includes(profile.id)
  )
);
}

    if (isHotelManager) {
  return (
    authorProfile?.hotel_id === profile.hotel_id &&
    authorProfile?.department_id === profile.department_id &&
    t.done
  );
}

 if (
  (profile.department_id === 2 ||
    profile.department_id === 4) &&
  profile.role === "pracownik"
) {
  return (
    authorProfile?.department_id ===
      profile.department_id &&
    authorProfile?.hotel_id ===
      profile.hotel_id &&
    t.hotel_id === profile.hotel_id &&
    t.done &&
    t.archivedBy?.includes(profile.id)
  );
}

if (
  profile.department_id === 3 &&
  profile.role === "pracownik"
) {
  return (
    authorProfile?.department_id === 3 &&
    authorProfile?.hotel_id === profile.hotel_id &&
    t.hotel_id === profile.hotel_id &&
    t.done
  );
}

return t.authorId === profile.id && t.archivedBy?.includes(profile.id);
  }).sort((a, b) => {
  const dateA = new Date(a.completedAt || a.createdAt).getTime();
  const dateB = new Date(b.completedAt || b.createdAt).getTime();

  return dateB - dateA;
}), [
  tasks,
  profile,
  isAdmin,
  isManager,
  isHotelManager,
  filterHotel,
  profilesById,
]);

const archivedSentRegularTasks =
  profile?.department_id === 3
    ? archivedSent.filter((task) => task.batch_id === null)
    : archivedSent;

    const {
  filteredArchivedReceived,
  filteredArchivedSentRegularTasks,
  filteredArchivedTaskBatches,
} = useMemo(() => {
  const query = archiveSearch
    .trim()
    .toLocaleLowerCase("pl-PL");

  if (!query) {
    return {
      filteredArchivedReceived: archivedReceived,
      filteredArchivedSentRegularTasks:
        archivedSentRegularTasks,
      filteredArchivedTaskBatches:
        archivedTaskBatches,
    };
  }

  const matchesTask = (task: Task) => {
    const author = profilesById.get(task.authorId);

    const completedBy = task.completedBy
      ? profilesById.get(task.completedBy)
      : undefined;

    const room =
      task.room_id !== null
        ? roomsById.get(task.room_id)
        : undefined;

    const areaIds = Array.from(
      new Set([
        ...(task.area_ids || []),
        ...(task.area_id !== null
          ? [task.area_id]
          : []),
      ]),
    );

    const areaNames = areaIds
      .map((areaId) => areasById.get(areaId)?.name || "")
      .join(" ");

    const searchableText = [
      task.title,
      room?.room_number || "",
      areaNames,
      task.hotel_id !== null
        ? `olimp ${task.hotel_id}`
        : "",
      author?.name || "",
      author?.surname || "",
      completedBy?.name || "",
      completedBy?.surname || "",
    ]
      .join(" ")
      .toLocaleLowerCase("pl-PL");

    return searchableText.includes(query);
  };

  const matchesBatch = (batch: TaskBatch) => {
    const author =
      profilesById.get(batch.author_id);

    const batchText = [
      batch.title,
      `olimp ${batch.hotel_id}`,
      author?.name || "",
      author?.surname || "",
    ]
      .join(" ")
      .toLocaleLowerCase("pl-PL");

    if (batchText.includes(query)) {
      return true;
    }

    return tasks.some(
      (task) =>
        task.batch_id === batch.id &&
        matchesTask(task),
    );
  };

  return {
    filteredArchivedReceived:
      archivedReceived.filter(matchesTask),

    filteredArchivedSentRegularTasks:
      archivedSentRegularTasks.filter(
        matchesTask,
      ),

    filteredArchivedTaskBatches:
      archivedTaskBatches.filter(matchesBatch),
  };
}, [
  archiveSearch,
  archivedReceived,
  archivedSentRegularTasks,
  archivedTaskBatches,
  tasks,
  profilesById,
  areasById,
  roomsById,
]);

  const historyTasks = isAdmin
  ? tasks.filter((t) => t.history_archived_at !== null)
  : [];

  const visibleTaskImageIds = useMemo(() => {
  const ids = new Set<number>();

  const addVisibleTasks = (
    list: Task[],
    limit: number,
  ) => {
    list
      .slice(0, limit)
      .forEach((task) => ids.add(task.id));
  };

  addVisibleTasks(
    received,
    visibleTaskLimits.received,
  );

  addVisibleTasks(
    sentRegularTasks,
    visibleTaskLimits.sent,
  );

  addVisibleTasks(
    filteredArchivedReceived,
    visibleTaskLimits.archived,
  );

  addVisibleTasks(
    filteredArchivedSentRegularTasks,
    visibleTaskLimits.archivedSent,
  );

  // Administrator nadal może oglądać archiwum historyczne.
  // Na razie zachowujemy tam pełną zgodność.
  if (isAdmin) {
    historyTasks.forEach((task) =>
      ids.add(task.id),
    );
  }

  return Array.from(ids);
}, [
  received,
  sentRegularTasks,
  filteredArchivedReceived,
  filteredArchivedSentRegularTasks,
  historyTasks,
  isAdmin,
  visibleTaskLimits,
]);

useEffect(() => {
  void loadTaskImagesForTasks(
    visibleTaskImageIds,
  );
}, [visibleTaskImageIds]);

  const Badge = ({ count }: { count: number }) => {
    if (!count) return null;

    return (
      <span className="ml-2 inline-flex min-w-6 h-6 items-center justify-center rounded-full bg-red-500 px-2 text-xs font-bold text-white shadow-sm">
        {count}
      </span>
    );
  };

const renderTaskMessages = (t: Task, mode: string) => {
  const comments =
    taskCommentsByTaskId.get(t.id) || [];

  return (
    <>
      <button
        type="button"
        onClick={async () => {
          if (openCommentsTaskId === t.id) {
            setOpenCommentsTaskId(null);
            return;
          }

          const startedAt = performance.now();

          const commentsForTask =
            await refreshTaskComments(t.id);

          await refreshTaskCommentImages(
            commentsForTask.map(
              (comment) => comment.id,
            ),
          );

          const durationMs =
            performance.now() - startedAt;

          void logPerformance(
            "comments_load_ms",
            durationMs,
            true,
            {
              taskId: t.id,
              commentsCount:
                commentsForTask.length,
            },
          );

          setOpenCommentsTaskId(t.id);
        }}
        className="mt-3 flex w-full items-center justify-between rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700"
      >
        <span>💬 Wiadomości</span>

        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs">
          {taskCommentCounts[t.id] ??
            comments.length}
        </span>
      </button>

      {openCommentsTaskId === t.id && (
        <div className="mt-2 rounded-2xl border border-stone-200 bg-white p-3">
          <div className="max-h-64 space-y-2 overflow-y-auto">
            {comments.length === 0 ? (
              <p className="py-3 text-center text-xs text-stone-500">
                Brak wiadomości. Możesz rozpocząć rozmowę.
              </p>
            ) : (
              comments.map((comment) => {
                const isOwnComment =
                  comment.author_id === profile?.id;

                const commentImages =
                  commentImagesByCommentId.get(
                    comment.id,
                  ) || [];

                const commentImageUrls =
                  commentImages.map(
                    (image) =>
                      signedCommentImageUrls[
                        image.id
                      ] || image.image_url,
                  );

                return (
                  <div
                    key={comment.id}
                    className={`flex ${
                      isOwnComment
                        ? "justify-end"
                        : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                        isOwnComment
                          ? "bg-stone-900 text-white"
                          : "border border-stone-200 bg-white text-stone-900"
                      }`}
                    >
                      <p
                        className={`mb-1 text-[11px] font-bold ${
                          isOwnComment
                            ? "text-stone-300"
                            : "text-stone-500"
                        }`}
                      >
                        {getProfileName(
                          comment.author_id,
                        )}
                      </p>

                      {comment.message && (
                        <p className="whitespace-pre-wrap text-sm">
                          {comment.message}
                        </p>
                      )}

                      {commentImageUrls.length >
                        0 && (
                        <div className="mt-2 grid grid-cols-3 gap-2">
                          {commentImageUrls.map(
                            (url, index) => (
                              <button
                                key={url}
                                type="button"
                                onClick={() => {
                                  setPreviewImages(
                                    commentImageUrls,
                                  );
                                  setPreviewIndex(
                                    index,
                                  );
                                  setPreviewImage(
                                    url,
                                  );
                                }}
                                className="overflow-hidden rounded-xl"
                              >
                                <img
                                  src={url}
                                  alt={`Zdjęcie ${index + 1}`}
                                  className="h-20 w-full object-cover"
                                />
                              </button>
                            ),
                          )}
                        </div>
                      )}

                      <p className="mt-1 text-[10px] text-stone-400">
                        {new Date(
                          comment.created_at,
                        ).toLocaleString(
                          "pl-PL",
                          {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          },
                        )}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {mode !== "history" && (
            <div className="mt-3">
              <div className="flex gap-2">
                <textarea
                  value={commentDraft}
                  onChange={(e) =>
                    setCommentDraft(
                      e.target.value,
                    )
                  }
                  placeholder="Napisz wiadomość..."
                  rows={2}
                  className="min-h-[44px] flex-1 resize-none rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none"
                />

                <button
                  type="button"
                  onClick={() =>
                    sendTaskComment(t.id)
                  }
                  disabled={
                    isSendingComment ||
                    (!commentDraft.trim() &&
                      selectedCommentImages.length ===
                        0)
                  }
                  className="self-end rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isSendingComment
                    ? "Wysyłanie..."
                    : "Wyślij"}
                </button>
              </div>

              <div className="mt-2">
                <label className="inline-flex cursor-pointer items-center rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 shadow-sm">
                  📷 Dodaj zdjęcia

                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(
                        e.target.files || [],
                      );

                      const allFiles = [
                        ...selectedCommentImages,
                        ...files,
                      ];

                      const uniqueFiles =
                        allFiles.filter(
                          (
                            file,
                            index,
                            array,
                          ) =>
                            index ===
                            array.findIndex(
                              (candidate) =>
                                candidate.name ===
                                  file.name &&
                                candidate.size ===
                                  file.size &&
                                candidate.lastModified ===
                                  file.lastModified,
                            ),
                        );

                      setSelectedCommentImages(
                        uniqueFiles.slice(0, 3),
                      );

                      e.target.value = "";
                    }}
                  />
                </label>

                {selectedCommentImages.length >
                  0 && (
                  <div className="mt-2 text-xs text-stone-600">
                    Wybrano zdjęcia:{" "}
                    {
                      selectedCommentImages.length
                    }
                    /3
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};

const matchesDirectArchiveSearch = (t: DirectTask) => {
  const searchableText = [
    t.title,
    getProfileName(t.author_id),
    ...t.recipients.map(
      (r) => `${r.name} ${r.surname || ""}`
    ),
  ].join(" ");

  return normalizeWorkerSearch(searchableText).includes(
    normalizeWorkerSearch(archiveSearch)
  );
};

const filteredDirectArchivedReceived =
  directArchivedReceived.filter(matchesDirectArchiveSearch);

const filteredDirectArchivedSent =
  directArchivedSent.filter(matchesDirectArchiveSearch);

const renderDirectArchivedTasks = (
  list: DirectTask[],
  mode: "received" | "sent"
) => {
  return list.map((t) => (
    <div
      key={`direct-archived-${mode}-${t.id}`}
      className="mb-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
    >
      <span className="rounded-lg bg-green-100 px-2 py-1 text-xs font-bold text-green-800">
        {mode === "sent"
          ? "WSZYSCY POTWIERDZILI"
          : "ZAPOZNANO SIĘ"}
      </span>

      <p className="mt-3 whitespace-pre-wrap break-words text-sm font-semibold text-stone-900">
        {t.title}
      </p>

      <p className="mt-2 text-xs text-stone-500">
        Od: {getProfileName(t.author_id)}
      </p>

      <p className="mt-1 text-xs text-stone-400">
        Wysłano:{" "}
        {new Date(t.created_at).toLocaleString("pl-PL", {
          timeZone: "Europe/Warsaw",
        })}
      </p>

      <div className="mt-3 space-y-2 rounded-xl bg-stone-50 p-3">
        {t.recipients.map((r) => (
          <div
            key={r.user_id}
            className="border-b border-stone-200 pb-2 last:border-0"
          >
            <p className="text-sm font-semibold text-stone-700">
              {r.name} {r.surname}
            </p>

            {r.confirmed_at && (
              <p className="text-xs text-green-700">
                ✓ Potwierdzono:{" "}
                {new Date(r.confirmed_at).toLocaleString(
                  "pl-PL",
                  {
                    timeZone: "Europe/Warsaw",
                  }
                )}
              </p>
            )}
          </div>
        ))}
      </div>

      {mode === "sent" && t.archived_at && (
        <p className="mt-3 text-xs text-stone-400">
          Zarchiwizowano:{" "}
          {new Date(t.archived_at).toLocaleString("pl-PL", {
            timeZone: "Europe/Warsaw",
          })}
        </p>
      )}
    </div>
  ));
};

  const renderTasks = (list: Task[], mode: string) => {
    if (list.length === 0) {
      return (
        <div className="mb-3 rounded-2xl border border-dashed border-stone-300 bg-white/60 p-4 text-center text-sm text-stone-500">
          Brak zadań w tej sekcji
        </div>
      );
    }

    return list.map((t) => {
      const attachments = getTaskImages(t.id);

   const comments = taskCommentsByTaskId.get(t.id) || [];

      const imagesOnly = attachments.filter(
        (item) => !item.file_type || item.file_type.startsWith("image/"),
      );

      const videosOnly = attachments.filter((item) =>
        item.file_type?.startsWith("video/"),
      );

      const allImageUrls = imagesOnly.map(
        (item) => signedImageUrls[item.id] || item.image_url,
      );

      return (
        <div
          key={t.id}
          className="mb-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-stone-900">
                {t.title}
              </p>

              <p className="mt-1 text-xs font-medium text-blue-700">
                🏨 {getHotelName(t.hotel_id)}
              </p>

<p className="mt-1 text-xs text-stone-500">
  👤 Wysłał: {getProfileName(t.authorId)}
  {t.createdAt && (
    <span>
      {" "}•{" "}
      {new Date(t.createdAt + "Z").toLocaleString("pl-PL", {
        timeZone: "Europe/Warsaw",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}
    </span>
  )}
</p>

              {t.departmentId === 1 && getTaskAreaNames(t) && (
                <p className="mt-1 text-xs font-medium text-stone-600">
                  📍 {getTaskAreaNames(t)}
                </p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {t.done ? (
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                    ✔ Wykonane
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                    W trakcie
                  </span>
                )}

                {mode === "archived" && (
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">
                    📦 Archiwum
                  </span>
                )}
              </div>

              <MediaGallery
                attachments={attachments}
                signedImageUrls={signedImageUrls}
                thumbnailImageUrls={thumbnailImageUrls}
                setPreviewImages={setPreviewImages}
                setPreviewIndex={setPreviewIndex}
                setPreviewImage={setPreviewImage}
              />

              <button
  type="button"
onClick={async () => {
  if (openCommentsTaskId === t.id) {
    setOpenCommentsTaskId(null);
    return;
  }

  const startedAt = performance.now();

  const commentsForTask =
    await refreshTaskComments(t.id);

  await refreshTaskCommentImages(
    commentsForTask.map((comment) => comment.id),
  );

  const durationMs = performance.now() - startedAt;

  void logPerformance(
    "comments_load_ms",
    durationMs,
    true,
    {
      taskId: t.id,
      commentsCount: commentsForTask.length,
    },
  );

  setOpenCommentsTaskId(t.id);
}}

  className="mt-3 flex w-full items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-700"
>
  <span>💬 Wiadomości</span>

  <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs">
    {taskCommentCounts[t.id] ?? comments.length}
  </span>
</button>

{openCommentsTaskId === t.id && (
  <div className="mt-2 rounded-2xl border border-stone-200 bg-stone-50 p-3">
    <div className="max-h-64 space-y-2 overflow-y-auto">
      {comments.length === 0 ? (
        <p className="py-3 text-center text-xs text-stone-500">
          Brak wiadomości. Możesz rozpocząć rozmowę.
        </p>
      ) : (
        comments.map((comment) => {
          const isOwnComment = comment.author_id === profile?.id;

          const commentImages =
  commentImagesByCommentId.get(comment.id) || [];

const commentImageUrls = commentImages.map(
  (image) =>
    signedCommentImageUrls[image.id] || image.image_url,
);

          return (
            <div
              key={comment.id}
              className={`flex ${
                isOwnComment ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                  isOwnComment
                    ? "bg-stone-900 text-white"
                    : "border border-stone-200 bg-white text-stone-900"
                }`}
              >
                <p
                  className={`mb-1 text-[11px] font-bold ${
                    isOwnComment ? "text-stone-300" : "text-stone-500"
                  }`}
                >
                  {getProfileName(comment.author_id)}
                </p>

               
  {comment.message && (
  <p className="whitespace-pre-wrap text-sm">
    {comment.message}
  </p>
)}

{commentImageUrls.length > 0 && (
  <div className="mt-2 grid grid-cols-3 gap-2">
    {commentImageUrls.map((url, index) => (
      <button
        key={url}
        type="button"
        onClick={() => {
          setPreviewImages(commentImageUrls);
          setPreviewIndex(index);
          setPreviewImage(url);
        }}
        className="overflow-hidden rounded-xl"
      >
        <img
          src={url}
          alt={`Zdjęcie ${index + 1}`}
          className="h-20 w-full object-cover"
        />
      </button>
    ))}
  </div>
)}
                <p
                  className={`mt-1 text-[10px] ${
                    isOwnComment ? "text-stone-400" : "text-stone-400"
                  }`}
                >
                  {new Date(comment.created_at).toLocaleString("pl-PL", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </div>
            </div>
          );
        })
      )}
    </div>

    {mode !== "history" && (
      <div className="mt-3">
  <div className="flex gap-2">
    <textarea
      value={commentDraft}
      onChange={(e) => setCommentDraft(e.target.value)}
      placeholder="Napisz wiadomość..."
      rows={2}
      className="min-h-[44px] flex-1 resize-none rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none"
    />

    <button
  type="button"
  onClick={() => sendTaskComment(t.id)}
  disabled={
    isSendingComment ||
    (!commentDraft.trim() && selectedCommentImages.length === 0)
  }
  className="self-end rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
>
  {isSendingComment ? "Wysyłanie..." : "Wyślij"}
</button>
  </div>

  <div className="mt-2">
    <label className="inline-flex cursor-pointer items-center rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 shadow-sm">
      📷 Dodaj zdjęcia
      <input
        type="file"
        accept="image/*"
        multiple
        className="hidden"
       onChange={(e) => {
  const files = Array.from(e.target.files || []);

  const allFiles = [
    ...selectedCommentImages,
    ...files,
  ];

  const uniqueFiles = allFiles.filter(
    (file, index, array) =>
      index ===
      array.findIndex(
        (candidate) =>
          candidate.name === file.name &&
          candidate.size === file.size &&
          candidate.lastModified === file.lastModified,
      ),
  );

  setSelectedCommentImages(uniqueFiles.slice(0, 3));

  e.target.value = "";
}}
      />
    </label>

    {selectedCommentImages.length > 0 && (
      <div className="mt-2 text-xs text-stone-600">
        Wybrano zdjęcia: {selectedCommentImages.length}/3
      </div>
    )}
  </div>
</div>
    )}
  </div>
)}

              {t.done && (
                <div className="mt-2 text-xs text-stone-500">
                  👤 Wykonał: {getProfileName(t.completedBy)}
                  {t.completedAt && (
                    <span>
                      {" "}
                      •{" "}
                      {new Date(t.completedAt + "Z").toLocaleString("pl-PL", {
                        timeZone: "Europe/Warsaw",
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  )}
                </div>
              )}
            </div>

            {mode === "received" && (
              <div className="shrink-0">
                                {!t.done ? (
                  canMarkTaskDone(t) && (
                    <button
                      onClick={() => markDone(t.id)}
                      className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-900 shadow-sm"
                    >
                      Zrobione
                    </button>
                  )
                ) : (
                  <button
                    onClick={() => archiveTask(t.id)}
                    className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 shadow-sm"
                  >
                    Archiwizuj
                  </button>
                )}
              </div>
            )}

           {mode === "sent" &&
  !t.done &&
  t.authorId === profile?.id && (
    <div className="flex shrink-0 flex-col gap-2">
      <button
        type="button"
        onClick={() => editTask(t.id)}
        className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 shadow-sm"
      >
        Edytuj
      </button>

      <button
        type="button"
        onClick={() => cancelTask(t.id)}
        className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 shadow-sm"
      >
        Wycofaj zadanie
      </button>
    </div>
  )}

            {mode === "sent" && t.done && (
              <div className="shrink-0">
                <button
                  onClick={() => archiveTask(t.id)}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 shadow-sm"
                >
                  Archiwizuj
                </button>
              </div>
            )}
          </div>
        </div>
      );
    });
  };

  const renderDirectHistoryArchive = () => {
  if (!isAdmin) return null;

  const monthGroups = directHistoryTasks.reduce<
    Record<string, DirectTaskHistory[]>
  >((groups, task) => {
    if (!task.archived_at) return groups;

    const monthKey = new Date(
      task.archived_at
    ).toLocaleDateString("pl-PL", {
      timeZone: "Europe/Warsaw",
      month: "long",
      year: "numeric",
    });

    if (!groups[monthKey]) {
      groups[monthKey] = [];
    }

    groups[monthKey].push(task);

    return groups;
  }, {});

  return (
    <details className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
      <summary className="cursor-pointer font-bold text-stone-900">
        📚 Archiwum historyczne – indywidualne
        {" "}({directHistoryTasks.length})
      </summary>

      <div className="mt-4 space-y-2">
        {directHistoryTasks.length === 0 && (
          <p className="text-sm text-stone-500">
            Brak zadań indywidualnych w archiwum historycznym.
          </p>
        )}

        {Object.entries(monthGroups).map(
          ([month, monthTasks]) => (
            <details
              key={month}
              className="rounded-2xl border border-stone-200 bg-stone-50 p-3"
            >
              <summary className="cursor-pointer font-bold text-stone-900">
                📅 {month} ({monthTasks.length})
              </summary>

              <div className="mt-3">
                {renderDirectArchivedTasks(
                  monthTasks,
                  "sent"
                )}
              </div>
            </details>
          )
        )}
      </div>
    </details>
  );
};

  const renderHistoryArchive = () => {
  if (!isAdmin) return null;

  if (historyTasks.length === 0) {
    return (
      <div className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
        <p className="text-sm text-stone-500">
          Brak zadań w archiwum historycznym.
        </p>
      </div>
    );
  }

  const monthGroups = historyTasks.reduce<Record<string, Task[]>>(
    (groups, task) => {
      if (!task.completedAt) return groups;

      const date = new Date(task.completedAt);

      const monthKey = `${date.getFullYear()}-${String(
        date.getMonth() + 1,
      ).padStart(2, "0")}`;

      if (!groups[monthKey]) {
        groups[monthKey] = [];
      }

      groups[monthKey].push(task);

      return groups;
    },
    {},
  );

  const sortedMonths = Object.entries(monthGroups).sort(([a], [b]) =>
    b.localeCompare(a),
  );

 return (
  <details className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
    <summary className="cursor-pointer font-bold text-stone-900">
      📚 Archiwum historyczne ({historyTasks.length})
    </summary>

    <div className="mt-4 space-y-2">
        {sortedMonths.map(([monthKey, monthTasks]) => {
          const [year, month] = monthKey.split("-").map(Number);

          const monthName = new Date(
            year,
            month - 1,
            1,
          ).toLocaleDateString("pl-PL", {
            month: "long",
            year: "numeric",
          });

          return (
            <details
              key={monthKey}
              className="rounded-2xl border border-stone-200 bg-stone-50 p-3"
            >
              <summary className="cursor-pointer font-bold text-stone-900">
                📅 {monthName} ({monthTasks.length})
              </summary>

              <div className="mt-3 space-y-2">
                {departments.map((department) => {
                  const departmentTasks = monthTasks.filter(
                    (task) => task.departmentId === department.id,
                  );

                  if (departmentTasks.length === 0) return null;

                  return (
                    <details
                      key={department.id}
                      className="rounded-xl border border-stone-200 bg-white p-3"
                    >
                      <summary className="cursor-pointer text-sm font-bold text-stone-800">
                        {department.name} ({departmentTasks.length})
                      </summary>

                      <div className="mt-3">
                        {renderTasks(departmentTasks, "history")}
                      </div>
                    </details>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </details>
  );
};

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-white via-blue-50 to-blue-200 flex items-center justify-center p-6">
        Ładowanie...
      </div>
    );
  }

  if (!profile) {
    return (
      <div
  className={`min-h-screen bg-gradient-to-br from-blue-100 via-blue-300 to-white flex items-center justify-center p-6 ${
    christmasTheme ? "christmas-background" : ""
  }`}
>
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl border border-stone-200">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-900 text-xl text-white">
              ✓
            </div>
            <h1 className="text-2xl font-bold text-stone-900">Task Hotel</h1>
            <p className="mt-1 text-sm text-stone-500">
              Zaloguj się do panelu zadań
            </p>
          </div>

          <div className="space-y-3">
            <input
              className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <input
              className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
              placeholder="Hasło"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <button
              onClick={signIn}
              className="w-full rounded-2xl bg-stone-900 py-3 text-sm font-bold text-white shadow-md"
            >
              Zaloguj
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
  className={`min-h-screen bg-gradient-to-br from-blue-100 via-blue-300 to-white flex items-center justify-center p-6 ${
    christmasTheme ? "christmas-background" : ""
  }`}
>
      <div className="mx-auto w-full max-w-xl">
        {showAreaPicker && profile.department_id === 1 && (
          <AreaPickerModal
            profile={profile}
            areas={areas}
            setProfile={setProfile}
            setShowAreaPicker={setShowAreaPicker}
          />
        )}
        {previewImage && (
          <ImagePreviewModal
            previewImage={previewImage}
            previewImages={previewImages}
            previewIndex={previewIndex}
            setPreviewImage={setPreviewImage}
            setPreviewImages={setPreviewImages}
            setPreviewIndex={setPreviewIndex}
            touchStartX={touchStartX}
          />
        )}

        <AppHeader
          profile={profile}
          toggleStatus={toggleStatus}
          enablePush={enablePush}
          signOut={signOut}
          setShowAreaPicker={setShowAreaPicker}
          getAreaName={getAreaName}
        />

        {isAdmin && (
  <div className="mb-4 rounded-3xl border border-red-200 bg-white p-4 shadow-sm">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-bold text-stone-900">
          ⚠️ Panel błędów
        </h2>

        <p className="mt-1 text-xs text-stone-500">
          Ostatnie błędy zapisane przez aplikację
        </p>
      </div>

     <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
     <button
  type="button"
  onClick={() => {
    const nextMode = !showArchivedErrors;
    setShowArchivedErrors(nextMode);
    void loadAppErrors(nextMode);
  }}
  disabled={errorsLoading}
  className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
>
  {showArchivedErrors ? "Pokaż aktywne" : "Pokaż archiwum"}
</button>
  <button
    type="button"
    onClick={() => void archiveAllAppErrors()}
    disabled={errorsLoading || appErrors.length === 0}
    className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
  >
    Archiwizuj wszystkie
  </button>

  <button
    type="button"
    onClick={() => void loadAppErrors()}
    disabled={errorsLoading}
    className="col-span-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50 sm:col-span-1"
  >
    {errorsLoading ? "Ładowanie..." : "Odśwież"}
  </button>
</div>
    </div>

    <div className="mt-4 space-y-2">
      {appErrors.length === 0 ? (
        <p className="rounded-xl bg-stone-50 p-3 text-center text-sm text-stone-500">
          Brak pobranych błędów.
        </p>
      ) : (
        appErrors.map((appError) => (
          <details
            key={appError.id}
            className="rounded-2xl border border-stone-200 bg-stone-50 p-3"
          >
            <summary className="cursor-pointer">
              <div className="mt-2">
                <p className="text-sm font-bold text-red-700">
                  {appError.error_type}
                </p>

                <p className="mt-1 text-xs text-stone-600">
                  {new Date(appError.created_at).toLocaleString("pl-PL", {
                    timeZone: "Europe/Warsaw",
                  })}
                </p>

                <p className="mt-1 text-sm text-stone-800">
                  {appError.message}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void archiveAppError(appError.id);
                  }}
                  className="mt-3 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700"
                >
                  Archiwizuj
                </button>
              </div>
            </summary>

            <div className="mt-3 border-t border-stone-200 pt-3 text-xs text-stone-600">
              <p>
                <strong>Hotel:</strong>{" "}
                {getHotelName(appError.hotel_id)}
              </p>

              <p>
                <strong>Użytkownik:</strong>{" "}
                {getProfileName(appError.user_id)}
              </p>

              <p>
                <strong>Ścieżka:</strong>{" "}
                {appError.page_path || "Brak danych"}
              </p>

              {appError.details && (
                <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl bg-stone-900 p-3 text-[11px] text-white">
                  {JSON.stringify(appError.details, null, 2)}
                </pre>
              )}
            </div>
          </details>
        ))
      )}
    </div>
  </div>
)}

        {(isManager || isAdmin) && (
          <div className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
            <label className="mb-2 block text-xs font-bold uppercase tracking-[0.2em] text-stone-500">
              Filtr hotelu
            </label>

            <select
              className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
              value={filterHotel}
              onChange={(e) => setFilterHotel(Number(e.target.value))}
            >
              <option value={0}>Wszystkie hotele</option>
              {hotels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {isAdmin && (
  <div className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
    <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-stone-500">
      Archiwizacja miesięczna
    </p>

    <button
      onClick={archivePreviousMonths}
      className="w-full rounded-2xl bg-stone-700 py-3 text-sm font-bold text-white shadow-md"
    >
      📚 Przenieś poprzednie miesiące do archiwum historycznego
    </button>
  </div>
)}

        <div className="mb-4 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm">
          <button
            onClick={() => setShowForm(!showForm)}
            className="w-full rounded-2xl bg-stone-900 py-3 text-sm font-bold text-white shadow-md"
          >
            {showForm ? "Zamknij formularz" : "+ Nowe zadanie"}
          </button>

          {showForm && (
            <div className="mt-4 space-y-3">
              {/* 1. HOTEL */}
{(isManager || isAdmin) &&
  selectedTargetType !== "selected_workers" && (
                <select
                  className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                  value={selectedHotel}
                  onChange={(e) => {
  const newHotelId = Number(e.target.value);

  setSelectedHotel(newHotelId);

  if (newHotelId === 1 && selectedDepartment === 4) {
    setSelectedDepartment(1);
  }

  setSelectedArea(null);
  setSelectedAreas([]);
}}
                >
                  {hotels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              )}

              {/* 2. TYP ODBIORCY */}
              <select
                className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                value={selectedTargetType}
                onChange={(e) => {
 setSelectedTargetType(
  e.target.value as
    | "department"
    | "housekeeping_manager"
    |  "reception_manager"
    | "selected_workers",
);
  setSelectedArea(null);
  setSelectedAreas([]);
  setSelectedRecipientType("team");
}}
              >
                <option value="department">Dział</option>
                <option value="housekeeping_manager">Manager pokojowych</option>
                {!hasRestrictedManagerAccess && (
  <option value="reception_manager">
    Manager recepcji
  </option>
)}
                {canCreateDirectTasks && (
  <option value="selected_workers">
    Wybrani pracownicy
  </option>
)}
              </select>

{canCreateDirectTasks && selectedTargetType === "selected_workers" && (
  <div className="space-y-2">

    <button
      type="button"
      onClick={() => setShowWorkerPicker((prev) => !prev)}
      className="flex w-full items-center justify-between rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm font-semibold text-stone-900"
    >
      <span>
        {selectedWorkerIds.length > 0
          ? `Wybrano pracowników: ${selectedWorkerIds.length}`
          : "Wybierz pracowników"}
      </span>

      <span>{showWorkerPicker ? "▲" : "▼"}</span>
    </button>

    {showWorkerPicker && (
      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-3">

        <input
          type="text"
          placeholder="🔍 Wpisz imię lub nazwisko..."
          value={workerSearch}
          onChange={(e) => setWorkerSearch(e.target.value)}
          className="w-full rounded-xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 placeholder:text-stone-400 outline-none"
        />

        <label className="flex items-center gap-3 border-b border-stone-200 pb-3 text-sm font-bold text-stone-900">
          <input
            type="checkbox"
            disabled={filteredWorkers.length === 0}
            checked={
              filteredWorkers.length > 0 &&
              filteredWorkers.every((p) =>
                selectedWorkerIds.includes(p.id)
              )
            }
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedWorkerIds((prev) =>
                  Array.from(
                    new Set([
                      ...prev,
                      ...filteredWorkers.map((p) => p.id),
                    ])
                  )
                );
              } else {
                setSelectedWorkerIds((prev) =>
                  prev.filter(
                    (id) =>
                      !filteredWorkers.some((p) => p.id === id)
                  )
                );
              }
            }}
            className="h-5 w-5"
          />

          Zaznacz wszystkie wyniki ({filteredWorkers.length})
        </label>

        <div className="max-h-60 space-y-1 overflow-y-auto">

          {filteredWorkers.map((p) => (
            <label
              key={p.id}
              className="flex cursor-pointer items-center gap-3 rounded-xl p-2 hover:bg-stone-100"
            >
              <input
                type="checkbox"
                checked={selectedWorkerIds.includes(p.id)}
                onChange={(e) => {
                  setSelectedWorkerIds((prev) =>
                    e.target.checked
                      ? Array.from(new Set([...prev, p.id]))
                      : prev.filter((id) => id !== p.id)
                  );
                }}
                className="h-5 w-5 shrink-0"
              />

              <div>
                <p className="text-sm font-semibold text-stone-900">
  {p.name} {p.surname}
</p>

                <p className="text-xs text-stone-500">
                  {getHotelName(p.hotel_id)} •{" "}
                  {p.department_id === 4
                    ? "PRALNIA"
                    : departments.find(
                        (d) => d.id === p.department_id
                      )?.name}
                </p>
              </div>
            </label>
          ))}

          {filteredWorkers.length === 0 && (
            <p className="p-2 text-sm text-stone-500">
              Nie znaleziono pracowników.
            </p>
          )}

        </div>

        <button
          type="button"
          onClick={() => {
            setShowWorkerPicker(false);
            setWorkerSearch("");
          }}
          className="w-full rounded-xl bg-stone-900 py-3 text-sm font-bold text-white"
        >
          Zatwierdź ({selectedWorkerIds.length})
        </button>

      </div>
    )}

    {selectedWorkerIds.length > 0 && (
      <div className="flex flex-wrap gap-1">
        {availableWorkers
          .filter((p) => selectedWorkerIds.includes(p.id))
          .map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                setSelectedWorkerIds((prev) =>
                  prev.filter((id) => id !== p.id)
                )
              }
              className="rounded-lg bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-800"
            >
              {p.name} {p.surname} ✕
            </button>
          ))}
      </div>
    )}

    <p className="text-xs text-stone-500">
      Każdy wybrany pracownik musi indywidualnie
      potwierdzić zapoznanie się z zadaniem.
    </p>

  </div>
)}

              {selectedTargetType === "department" && (
                <>
                  {/* 3. DZIAŁ */}
                  <select
                    className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                    value={selectedDepartment}
                   onChange={(e) => {
  setSelectedDepartment(Number(e.target.value));
  setSelectedArea(null);
  setSelectedAreas([]);
  setSelectedRecipientType("team");
}}
                  >
                    <option value={1}>POKOJOWE</option>
                    <option value={2}>KONSERWATORZY</option>
                    <option value={3}>RECEPCJA</option>
                    {(isManager || isAdmin
  ? selectedHotel !== 1
  : profile?.hotel_id !== 1) && (
  <option value={4}>PRALNIA</option>
)}
                  </select>

                  {selectedDepartment === 1 && (
                    <select
                      className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                      value={selectedRecipientType}
                      onChange={(e) => {
  setSelectedRecipientType(
    e.target.value as "team" | "hotel_manager",
  );
  setSelectedArea(null);
  setSelectedAreas([]);
}}
                    >
                      <option value="team">Zespół pokojowych</option>
                      <option value="hotel_manager">
                      Kierowniczka pokojowych{" "}
                      {getHotelName(
                        isManager || isAdmin ? selectedHotel : profile.hotel_id
                      )}
                    </option>
                    </select>
                  )}

                  {profile?.department_id === 3 &&
  selectedDepartment === 1 &&
  selectedRecipientType === "team" && (
    <div className="rounded-2xl border border-stone-300 bg-stone-50 p-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-[0.15em] text-stone-500">
        Numery pokoi wyjzadowych
      </p>

      <textarea
        className="min-h-24 w-full rounded-xl border border-stone-300 bg-white p-3 text-sm text-stone-900 outline-none"
        placeholder="Np. 101, 102, 205, 307"
        value={bulkRoomInput}
        onChange={(e) => setBulkRoomInput(e.target.value)}
      />

      {bulkRoomNumbers.length > 0 && (
        <div className="mt-3 space-y-1 text-xs text-stone-600">
          <p>
            Wpisano: <strong>{bulkRoomNumbers.length}</strong>
          </p>

          <p>
            Rozpoznano: <strong>{matchedBulkRooms.length}</strong>
          </p>

          {Object.entries(bulkRoomAreaSummary).map(([areaId, count]) => {
  const area = areas.find(
    (item) => item.id === Number(areaId),
  );

  return (
    <p key={areaId}>
      {area?.name || `Obszar ${areaId}`}:{" "}
      <strong>{count} pokoi</strong>
    </p>
  );
})}

          {unknownBulkRoomNumbers.length > 0 && (
            <p className="text-red-600">
              Nie znaleziono:{" "}
              <strong>{unknownBulkRoomNumbers.join(", ")}</strong>
            </p>
          )}
        </div>
      )}
    </div>
  )}

                  {/* 4. OBSZARY - tylko dla zespołu pokojowych */}
                    {selectedDepartment === 1 &&
                      selectedRecipientType === "team" &&
                      !(
                        profile?.department_id === 3 &&
                        bulkRoomNumbers.length > 0
                      ) && (
                    <div className="rounded-2xl border border-stone-300 bg-stone-50 p-3">
  <button
    type="button"
    onClick={() => setShowTaskAreas((prev) => !prev)}
    className="flex w-full items-center justify-between text-left"
  >
    <span className="text-xs font-bold uppercase tracking-[0.15em] text-stone-500">
      Obszary / piętra
    </span>

    <span className="text-sm text-stone-500">
      {showTaskAreas ? "▲" : "▼"}
    </span>
  </button>

  {selectedAreas.length > 0 && (
    <p className="mt-2 text-xs text-stone-600">
      Wybrano: <strong>{selectedAreas.length}</strong>
    </p>
  )}

  {showTaskAreas && (
    <div className="mt-3 space-y-2">
      {areas
        .filter(
          (area) =>
            area.hotel_id ===
            (isManager || isAdmin
              ? selectedHotel
              : profile.hotel_id),
        )
        .map((area) => (
          <label
            key={area.id}
            className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm text-stone-900"
          >
            <input
              type="checkbox"
              checked={selectedAreas.includes(area.id)}
              onChange={() => {
                setSelectedAreas((prev) =>
                  prev.includes(area.id)
                    ? prev.filter((id) => id !== area.id)
                    : [...prev, area.id],
                );
              }}
            />

            <span>{area.name}</span>
          </label>
        ))}
    </div>
  )}
</div>
                    )}
                </>
              )}

              {/* 4. TREŚĆ ZADANIA */}
              <input
                className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                placeholder="Treść zadania"
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
              />

              {/* 5. ZDJĘCIA I FILMY */}
              {selectedTargetType !== "selected_workers" && (
  <>
              <label className="block text-xs font-bold uppercase tracking-[0.2em] text-stone-500">
                📎 Zdjęcia i filmy
              </label>

              <input
                type="file"
                accept="image/*,video/*"
                multiple
                className="w-full rounded-2xl border border-stone-300 bg-stone-50 p-3 text-sm text-stone-900 outline-none"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);

                  const images = files.filter((file) =>
                    file.type.startsWith("image/"),
                  );

                  const videos = files.filter((file) =>
                    file.type.startsWith("video/"),
                  );

                  if (images.length > 10) {
                    alert("Możesz dodać maksymalnie 10 zdjęć.");
                    e.target.value = "";
                    return;
                  }

                  if (videos.length > 1) {
                    alert("Możesz dodać maksymalnie 1 film.");
                    e.target.value = "";
                    return;
                  }

                  setSelectedAttachments(files);
                }}
              />

              {selectedAttachments.length > 0 && (
  <div className="rounded-xl bg-stone-50 p-3">
    <p className="mb-2 text-xs font-bold text-stone-500">
      Wybrane pliki ({selectedAttachments.length})
    </p>

    <div className="space-y-1">
      {selectedAttachments.map((file, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2"
        >
          <div className="min-w-0 truncate text-xs text-stone-700">
            {file.type.startsWith("image/")
              ? "🖼️ "
              : file.type.startsWith("video/")
                ? "🎥 "
                : "📄 "}
            {file.name}
          </div>

          <button
            type="button"
            onClick={() =>
              setSelectedAttachments((prev) =>
                prev.filter((_, i) => i !== index)
              )
            }
            className="shrink-0 rounded-lg bg-red-100 px-2 py-1 text-xs font-bold text-red-700"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  </div>
)}

              {/* 6. WYŚLIJ */}
                </>
)}

{selectedTargetType === "selected_workers" && (
  <div className="rounded-xl bg-stone-100 p-3 text-xs text-stone-500">
    Zadania wymagające potwierdzenia obsługują obecnie
    wyłącznie treść tekstową.

    {selectedAttachments.length > 0 && (
      <button
        type="button"
        onClick={() => setSelectedAttachments([])}
        className="mt-2 block font-bold text-red-600"
      >
        Usuń wcześniej wybrane załączniki
      </button>
    )}
  </div>
)}
              <button
              onClick={addTask}
              disabled={isSending}
              className="w-full rounded-2xl bg-stone-900 py-3 text-sm font-bold text-white shadow-md disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? "Wysyłanie..." : "Wyślij zadanie"}
            </button>
            </div>
          )}
        </div>

        <button
          onClick={() => toggleSection("otrzymane")}
          className="mb-2 flex w-full items-center justify-between rounded-2xl border border-stone-200 bg-white p-4 text-left font-bold text-stone-900 shadow-sm"
        >
          <span>📥 Otrzymane</span>
          <Badge count={received.length + directReceived.length} />
        </button>

    {openSections.otrzymane && (
  <>
    {directReceived.map((t) => (
      <div
        key={`direct-received-${t.id}`}
        className="mb-3 rounded-2xl border border-blue-300 bg-white p-4 shadow-sm"
      >
        <div className="mb-3">
          <span className="rounded-lg bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">
            WYMAGA POTWIERDZENIA
          </span>
        </div>

        <p className="whitespace-pre-wrap break-words text-sm font-semibold text-stone-900">
          {t.title}
        </p>

        <p className="mt-2 text-xs text-stone-500">
          Od: {getProfileName(t.author_id)}
        </p>

        <p className="mt-1 text-xs text-stone-400">
          {new Date(t.created_at).toLocaleString("pl-PL", {
            timeZone: "Europe/Warsaw",
          })}
        </p>

        <button
          type="button"
          disabled={confirmingDirectTaskId !== null}
          onClick={() => confirmDirectTask(t.id)}
          className="mt-4 w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {confirmingDirectTaskId === t.id
            ? "Potwierdzanie..."
            : "Zapoznałem się"}
        </button>
      </div>
    ))}

    {(received.length > 0 || directReceived.length === 0) &&
      renderTasks(
        received.slice(0, visibleTaskLimits.received),
        "received",
      )}

    {received.length > visibleTaskLimits.received && (
      <button
        type="button"
        onClick={() =>
          setVisibleTaskLimits((prev) => ({
            ...prev,
            received: prev.received + 30,
          }))
        }
        className="mb-3 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700"
      >
        Pokaż kolejne 30
      </button>
    )}
  </>
)}

        <button
          onClick={() => toggleSection("wysłane")}
          className="mb-2 mt-3 flex w-full items-center justify-between rounded-2xl border border-stone-200 bg-white p-4 text-left font-bold text-stone-900 shadow-sm"
        >
          <span>📤 Wysłane</span>
          <Badge
          count={
  sentRegularTasks.length +
  sentTaskBatches.length +
  directSent.length
}/>
        </button>

        {openSections.wysłane && (
  <>
    {directSent.map((t) => {
      const confirmedCount = t.recipients.filter(
        (r) => !!r.confirmed_at
      ).length;

      const totalCount = t.recipients.length;

      const allConfirmed =
        totalCount > 0 && confirmedCount === totalCount;

      const progress =
        totalCount > 0
          ? (confirmedCount / totalCount) * 100
          : 0;

      return (
        <div
          key={`direct-sent-${t.id}`}
          className="mb-3 rounded-2xl border border-blue-300 bg-white p-4 shadow-sm"
        >
          <span className="rounded-lg bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">
            WYMAGA POTWIERDZENIA
          </span>

          <p className="mt-3 whitespace-pre-wrap break-words text-sm font-semibold text-stone-900">
            {t.title}
          </p>

          <p className="mt-2 text-xs text-stone-400">
            {new Date(t.created_at).toLocaleString("pl-PL", {
              timeZone: "Europe/Warsaw",
            })}
          </p>

          <div className="mt-4 rounded-xl bg-stone-50 p-3">

            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold text-stone-700">
                Potwierdzenia
              </span>

              <span
                className={`text-sm font-bold ${
                  allConfirmed
                    ? "text-green-600"
                    : "text-blue-600"
                }`}
              >
                {confirmedCount}/{totalCount}
              </span>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full rounded-full transition-all ${
                  allConfirmed
                    ? "bg-green-600"
                    : "bg-blue-600"
                }`}
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="mt-3 space-y-2">
              {t.recipients.map((r) => (
                <div
                  key={r.user_id}
                  className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2 last:border-0"
                >
                  <div>
                    <p className="text-sm font-semibold text-stone-800">
                      {r.name} {r.surname}
                    </p>

                    <p className="text-xs text-stone-500">
                      {getHotelName(r.hotel_id)}
                    </p>
                  </div>

                  <div className="text-right">
                    {r.confirmed_at ? (
                      <>
                        <p className="text-xs font-bold text-green-600">
                          ✓ Potwierdzono
                        </p>

                        <p className="text-xs text-stone-400">
                          {new Date(
                            r.confirmed_at
                          ).toLocaleString("pl-PL", {
                            timeZone: "Europe/Warsaw",
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs font-bold text-amber-600">
                        Oczekuje
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={
              !allConfirmed ||
              archivingDirectTaskId !== null
            }
            onClick={() => archiveDirectTask(t.id)}
            className="mt-4 w-full rounded-xl bg-stone-900 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {archivingDirectTaskId === t.id
              ? "Archiwizowanie..."
              : allConfirmed
                ? "Archiwizuj"
                : `Archiwizuj (${confirmedCount}/${totalCount})`}
          </button>

          {!allConfirmed && (
            <p className="mt-2 text-center text-xs text-stone-500">
              Brakuje potwierdzeń: {totalCount - confirmedCount}
            </p>
          )}
        </div>
      );
    })}

    {sentTaskBatchesForDisplay.map((batch) => {
  const stats = getTaskBatchStats(batch.id);

  const batchTasks = tasks
    .filter((task) => task.batch_id === batch.id)
    .sort((a, b) => {
      const roomA =
       roomsById.get(a.room_id ?? -1)?.room_number || ""

      const roomB =
        roomsById.get(b.room_id ?? -1)?.room_number || ""

      return roomA.localeCompare(roomB, "pl", {
        numeric: true,
      });
    });

  return (
        <div
          key={`batch-${batch.id}`}
          className="mb-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-stone-500">
                📦 Zadanie zbiorcze
              </p>

              <h3 className="mt-1 font-bold text-stone-900">
                {batch.title}
              </h3>
              <p className="mt-1 text-xs text-stone-500">
                👤 Wysłał: {getProfileName(batch.author_id)}
              </p>

              <p className="mt-1 text-xs text-stone-500">
                🏨 {getHotelName(batch.hotel_id)}
              </p>
            </div>

            <div className="rounded-xl bg-stone-100 px-3 py-2 text-sm font-bold text-stone-900">
              {stats.completed}/{stats.total}
            </div>
          </div>

          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full rounded-full bg-stone-900"
                style={{
                  width:
                    stats.total > 0
                      ? `${(stats.completed / stats.total) * 100}%`
                      : "0%",
                }}
              />
            </div>

            <div className="mt-2 flex justify-between text-xs text-stone-500">
              <span>
                Wykonano: <strong>{stats.completed}</strong>
              </span>

              <span>
                Pozostało: <strong>{stats.remaining}</strong>
              </span>
            </div>
          </div>

{batch.author_id === profile?.id && (
  <button
    type="button"
    onClick={() => editTaskBatchRooms(batch.id)}
    className="mt-3 w-full rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 shadow-sm"
  >
    Edytuj pokoje
  </button>
)}

<button
  type="button"
  onClick={() =>
    setOpenTaskBatchId((prev) =>
      prev === batch.id ? null : batch.id,
    )
  }
  className="mt-3 w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-700"
>
  {openTaskBatchId === batch.id
    ? "Ukryj pokoje"
    : "Pokaż pokoje"}
</button>

{openTaskBatchId === batch.id && (
  <div className="mt-3 space-y-2">
    {batchTasks.map((task) => {
      const room =
  task.room_id !== null
    ? roomsById.get(task.room_id)
    : undefined;

      const area = areas.find(
        (item) => item.id === task.area_id,
      );

      return (
  <div
    key={task.id}
    className="rounded-xl bg-stone-50 px-3 py-2 text-sm"
  >
    <div className="flex items-center justify-between gap-3">
      <div>
        <span className="font-semibold text-stone-900">
          Pokój {room?.room_number || "—"}
        </span>

        {area && (
          <span className="ml-2 text-xs text-stone-500">
            {area.name}
          </span>
        )}
      </div>

      <span
        className={
          task.done
            ? "font-semibold text-green-700"
            : "font-semibold text-amber-700"
        }
      >
        {task.done ? "✅ Wykonane" : "⏳ Oczekuje"}
      </span>
    </div>

    {renderTaskMessages(task, "sent")}
  </div>
);
    })}
  </div>
)}

{(
  batch.author_id === profile?.id ||
  (
    profile?.department_id === 3 &&
    profile?.role === "pracownik" &&
    batch.hotel_id === profile.hotel_id
  )
) &&
  stats.total > 0 &&
  stats.completed === stats.total && (
  <button
    type="button"
    onClick={() => archiveTaskBatch(batch.id)}
    className="mt-3 w-full rounded-xl bg-stone-900 px-3 py-2 text-sm font-bold text-white"
  >
    Archiwizuj
  </button>
)}

          <p className="mt-3 text-xs text-stone-400">
            {new Date(batch.created_at).toLocaleString("pl-PL")}
          </p>
        </div>
      );
    })}

    <>
  {(sentRegularTasksForDisplay.length > 0 ||
  directSent.length === 0) &&
  renderTasks(
    sentRegularTasksForDisplay.slice(0, visibleTaskLimits.sent),
    "sent",
  )}

  {sentRegularTasks.length > visibleTaskLimits.sent && (
    <button
      type="button"
      onClick={() =>
        setVisibleTaskLimits((prev) => ({
          ...prev,
          sent: prev.sent + 30,
        }))
      }
      className="mb-3 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700"
    >
      Pokaż kolejne 30
    </button>
  )}
</>
  </>
)}

        <button
          onClick={() => toggleSection("archiwum")}
          className="mb-2 mt-3 flex w-full items-center justify-between rounded-2xl border border-stone-200 bg-white p-4 text-left font-bold text-stone-900 shadow-sm"
        >
          <span>📦 Archiwum</span>
        </button>

{openSections.archiwum && (
  <>
    <div className="mb-4 mt-3">
      <div className="relative">
        <input
          type="text"
          value={archiveSearch}
          onChange={(e) => setArchiveSearch(e.target.value)}
          placeholder="🔎 Szukaj w archiwum..."
          className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 pr-10 text-sm text-stone-900 shadow-sm outline-none focus:border-stone-500"
        />
        {archiveSearch && (
          <button
            type="button"
            onClick={() => setArchiveSearch("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-lg text-stone-400"
            aria-label="Wyczyść wyszukiwanie"
          >
            ×
          </button>
        )}
      </div>
    </div>

    <div className="mb-2 mt-3 text-xs font-bold uppercase tracking-[0.2em] text-stone-500">
      Otrzymane
    </div>

            <>
  {renderDirectArchivedTasks(
  filteredDirectArchivedReceived,
  "received"
)}

{(filteredArchivedReceived.length > 0 ||
  filteredDirectArchivedReceived.length === 0) &&
  renderTasks(
    filteredArchivedReceived.slice(
      0,
      visibleTaskLimits.archived,
    ),
    "archived",
  )}

  {filteredArchivedReceived.length >
  visibleTaskLimits.archived && (
    <button
      type="button"
      onClick={() =>
        setVisibleTaskLimits((prev) => ({
          ...prev,
          archived: prev.archived + 30,
        }))
      }
      className="mb-3 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700"
    >
      Pokaż kolejne 30
    </button>
  )}
</>

            <div className="mb-2 mt-4 text-xs font-bold uppercase tracking-[0.2em] text-stone-500">
              Wysłane
            </div>

            <>
 {filteredArchivedTaskBatches.map((batch) => {
  const stats = getTaskBatchStats(batch.id);

  const batchTasks = tasks
    .filter((task) => task.batch_id === batch.id)
    .sort((a, b) => {
      const roomA =
        roomsById.get(a.room_id ?? -1)?.room_number || ""

      const roomB =
       roomsById.get(b.room_id ?? -1)?.room_number || ""

      return roomA.localeCompare(roomB, "pl", {
        numeric: true,
      });
    });

  return (
      <div
        key={`archived-batch-${batch.id}`}
        className="mb-3 rounded-3xl border border-stone-200 bg-white p-4 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-stone-500">
              📦 Zadanie zbiorcze
            </p>

            <h3 className="mt-1 font-bold text-stone-900">
              {batch.title}
            </h3>
                        <p className="mt-1 text-xs text-stone-500">
              👤 Wysłał: {getProfileName(batch.author_id)}
            </p>

            <p className="mt-1 text-xs text-stone-500">
              🏨 {getHotelName(batch.hotel_id)}
            </p>
          </div>

          <div className="rounded-xl bg-green-50 px-3 py-2 text-sm font-bold text-green-700">
            {stats.completed}/{stats.total}
          </div>
        </div>

        <p className="mt-3 text-sm font-semibold text-green-700">
          ✅ Wszystkie pokoje wykonane
        </p>

<button
  type="button"
  onClick={() =>
    setOpenTaskBatchId((prev) =>
      prev === batch.id ? null : batch.id,
    )
  }
  className="mt-3 w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-700"
>
  {openTaskBatchId === batch.id
    ? "Ukryj pokoje"
    : "Pokaż pokoje"}
</button>

{openTaskBatchId === batch.id && (
  <div className="mt-3 space-y-2">
    {batchTasks.map((task) => {
     const room =
  task.room_id !== null
    ? roomsById.get(task.room_id)
    : undefined;

      const area = areas.find(
        (item) => item.id === task.area_id,
      );

     return (
  <div
    key={task.id}
    className="rounded-xl bg-stone-50 px-3 py-2 text-sm"
  >
    <div className="flex items-center justify-between gap-3">
      <div>
        <span className="font-semibold text-stone-900">
          Pokój {room?.room_number || "—"}
        </span>

        {area && (
          <span className="ml-2 text-xs text-stone-500">
            {area.name}
          </span>
        )}
      </div>

      <span className="font-semibold text-green-700">
        ✅ Wykonane
      </span>
    </div>

    {renderTaskMessages(task, "archived")}
  </div>
);
    })}
  </div>
)}

        <p className="mt-2 text-xs text-stone-400">
          Zarchiwizowano:{" "}
          {batch.archived_at
            ? new Date(batch.archived_at).toLocaleString("pl-PL")
            : "—"}
        </p>
      </div>
    );
  })}

  <>
  {renderDirectArchivedTasks(
  filteredDirectArchivedSent,
  "sent"
)}

{(filteredArchivedSentRegularTasks.length > 0 ||
  filteredDirectArchivedSent.length === 0) &&
  renderTasks(
    filteredArchivedSentRegularTasks.slice(
      0,
      visibleTaskLimits.archivedSent,
    ),
    "archived",
  )}

  {filteredArchivedSentRegularTasks.length >
  visibleTaskLimits.archivedSent && (
    <button
      type="button"
      onClick={() =>
        setVisibleTaskLimits((prev) => ({
          ...prev,
          archivedSent: prev.archivedSent + 30,
        }))
      }
      className="mb-3 w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700"
    >
      Pokaż kolejne 30
    </button>
  )}
</>
</>
          </>
        )}
        {isAdmin && renderHistoryArchive()}
        {isAdmin && renderDirectHistoryArchive()}
      </div>
    </div>
  );
}