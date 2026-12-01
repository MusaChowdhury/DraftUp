"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  userInternalCreate,
  userInternalDelete,
  userInternalList,
  userInternalUpdate,
  UserRepresent,
  UserUpdateInternal,
} from "@/lib/backend-client-wrapper";
import { useAuth } from "@/lib/backend-auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

const userFormSchema = z.object({
  username: z.string().optional(),
  password: z.string().optional(),
  role: z.enum(["user", "admin"]).optional(),
});

type UserFormValues = z.infer<typeof userFormSchema>;

export default function UsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<UserRepresent[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [limit] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRepresent | null>(null);

  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const [alertConfig, setAlertConfig] = useState<{
    title: string;
    description: string;
    type: "success" | "error" | "confirm";
    onConfirm?: () => void;
  }>({
    title: "",
    description: "",
    type: "success",
  });

  const form = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema),
    defaultValues: {
      username: "",
      password: "",
      role: "user",
    },
  });

  const showAlert = (
    title: string,
    description: string,
    type: "success" | "error" | "confirm" = "success",
    onConfirm?: () => void,
  ) => {
    setAlertConfig({ title, description, type, onConfirm });
    setIsAlertOpen(true);
  };

  const fetchUsers = useCallback(
    async (background = false) => {
      const { data, error } = await userInternalList(offset, limit);
      if (error) {
        if (!background) showAlert("Error", error, "error");
      } else if (data) {
        setUsers(data.data);
        setTotalCount(data.count);
      }
      if (!background) setIsLoading(false);
    },
    [offset, limit],
  );

  useEffect(() => {
    const run = async () => {
      await fetchUsers();
    };

    run().then(() => {});

    return () => {};
  }, [fetchUsers]);

  useEffect(() => {
    const intervalId = setInterval(() => {
      fetchUsers(true).then(() => {});
    }, 5000);
    return () => clearInterval(intervalId);
  }, [fetchUsers]);

  const handleOpenCreate = () => {
    setEditingUser(null);
    form.reset({
      username: "",
      password: "",
      role: "user",
    });
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (targetUser: UserRepresent) => {
    setEditingUser(targetUser);
    form.reset({
      username: "",
      password: "",
      role: targetUser.role,
    });
    setIsDialogOpen(true);
  };

  const onSubmit = async (values: UserFormValues) => {
    if (editingUser) {
      const payload: UserUpdateInternal = {};
      if (values.role !== editingUser.role) payload.role = values.role;
      if (values.password) payload.password = values.password;
      if (values.username && values.username !== editingUser.username)
        payload.username = values.username;

      if (Object.keys(payload).length === 0) {
        showAlert("Info", "No changes made", "success");
        setIsDialogOpen(false);
        return;
      }

      const { error } = await userInternalUpdate(editingUser.username, payload);

      if (error) {
        showAlert("Error", error, "error");
      } else {
        setEditingUser(null);
        showAlert("Success", "User updated successfully", "success");
        setIsDialogOpen(false);
        void fetchUsers();
      }
    } else {
      const { error } = await userInternalCreate(
        values.username || "",
        values.password || "",
        values.role || "user",
      );

      if (error) {
        showAlert("Error", error, "error");
      } else {
        showAlert("Success", "User created successfully", "success");
        setIsDialogOpen(false);
        void fetchUsers();
      }
    }
  };

  const handleDeleteClick = (targetUsername: string) => {
    showAlert(
      "Confirm Delete",
      `Are you sure you want to delete user ${targetUsername}? This action cannot be undone.`,
      "confirm",
      async () => {
        const { error } = await userInternalDelete(targetUsername);
        if (error) {
          showAlert("Error", error, "error");
          return;
        }
        showAlert("Success", `User ${targetUsername} deleted`, "success");
        await fetchUsers();
      },
    );
  };

  if (user?.role !== "admin") {
    return (
      <div className="p-8 text-center text-red-500">
        Access Denied: Admins only.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-0">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">User Management</h2>
          <p className="text-muted-foreground">
            Manage system users and their roles.
          </p>
        </div>
        <Button onClick={handleOpenCreate}>
          <Plus className="mr-2 h-4 w-4" /> Add User
        </Button>
      </div>

      <div className="rounded-md border bg-white dark:bg-gray-800 shadow">
        <div className="relative w-full overflow-auto">
          {/* Mobile View */}
          <div className="block md:hidden">
            {isLoading ? (
              <div className="p-4 text-center">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
              </div>
            ) : users.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground">
                No users found.
              </div>
            ) : (
              <div className="space-y-4 p-4">
                {users.map((userData) => (
                  <div
                    key={userData.username}
                    className="flex flex-col space-y-3 rounded-lg border p-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{userData.username}</span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                          userData.role === "admin"
                            ? "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300"
                            : "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300"
                        }`}
                      >
                        {userData.role}
                      </span>
                    </div>
                    {/* Source field removed as requested */}
                    <div className="flex justify-end space-x-2 pt-2 border-t">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(userData)}
                      >
                        <Pencil className="h-4 w-4 text-blue-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteClick(userData.username)}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Desktop View */}
          <table className="hidden md:table w-full caption-bottom text-sm text-left">
            <thead className="[&_tr]:border-b">
              <tr className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                  Username
                </th>
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground">
                  Role
                </th>
                <th className="h-12 px-4 align-middle font-medium text-muted-foreground text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="[&_tr:last-child]:border-0">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="h-24 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto" />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="h-24 text-center text-muted-foreground"
                  >
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((userData) => (
                  <tr
                    key={userData.username}
                    className="border-b transition-colors hover:bg-muted/50"
                  >
                    <td className="p-4 align-middle font-medium">
                      {userData.username}
                    </td>
                    <td className="p-4 align-middle">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 ${
                          userData.role === "admin"
                            ? "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300"
                            : "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300"
                        }`}
                      >
                        {userData.role}
                      </span>
                    </td>
                    <td className="p-4 align-middle text-right space-x-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(userData)}
                      >
                        <Pencil className="h-4 w-4 text-blue-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteClick(userData.username)}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-end space-x-2 py-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setIsLoading(true);
            setOffset(Math.max(0, offset - limit));
          }}
          disabled={offset === 0 || isLoading}
        >
          Previous
        </Button>
        <span className="text-sm text-muted-foreground">
          Page {Math.floor(offset / limit) + 1} of{" "}
          {Math.ceil(totalCount / limit)}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setIsLoading(true);
            setOffset(offset + limit);
          }}
          disabled={offset + limit >= totalCount || isLoading}
        >
          Next
        </Button>
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-106.25 max-w-[95vw] p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>
              {editingUser ? "Edit User" : "Create User"}
            </DialogTitle>
            <DialogDescription>
              {editingUser
                ? "Update user details. Leave fields blank to keep unchanged."
                : "Add a new user to the system."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-4"
              autoComplete="off"
            >
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={editingUser ? "(Unchanged)" : "Username"}
                        autoComplete="off"
                        data-lpignore="true"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        placeholder={editingUser ? "(Unchanged)" : "Password"}
                        {...field}
                        autoComplete="off"
                        data-lpignore="true"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a role" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="user">User</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isAlertOpen} onOpenChange={setIsAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{alertConfig.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {alertConfig.description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {alertConfig.type === "confirm" ? (
              <>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    alertConfig.onConfirm?.();
                    setIsAlertOpen(false);
                  }}
                  className="bg-red-600 text-white hover:bg-red-700"
                >
                  Delete
                </AlertDialogAction>
              </>
            ) : (
              <AlertDialogAction onClick={() => setIsAlertOpen(false)}>
                OK
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
