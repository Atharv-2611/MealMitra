import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useDonations } from '../../context/DonationContext';
import { Button } from '../../components/common/Button';
import {
  Bell,
  CheckCircle2,
  Clock,
  ArrowRight,
  UtensilsCrossed,
  Info,
  Trash2,
  AlertTriangle,
  RotateCw,
  Loader2,
  Check
} from 'lucide-react';

/**
 * Validates that a navigation target is a safe internal relative path.
 * Disallows external URLs, protocol-relative URLs (//), and javascript: schemes.
 */
export const isSafeInternalLink = (url) => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (trimmed.includes('://') || trimmed.toLowerCase().startsWith('javascript:')) return false;
  return true;
};

export const NotificationsPage = () => {
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshNotifications,
    loading,
    error: contextError
  } = useDonations();

  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const [actionLoadingId, setActionLoadingId] = useState(null); // id or 'all' or 'refresh'
  const [pageError, setPageError] = useState(null);
  const [successNotice, setSuccessNotice] = useState(null);

  // Sync on page open to ensure fresh data
  useEffect(() => {
    if (typeof refreshNotifications === 'function') {
      refreshNotifications().catch((err) => {
        console.warn('[NotificationsPage] Refresh on mount failed:', err.message);
      });
    }
  }, [refreshNotifications]);

  const activeError = pageError || contextError;

  const handleRefresh = async () => {
    if (actionLoadingId) return;
    setActionLoadingId('refresh');
    setPageError(null);
    try {
      if (typeof refreshNotifications === 'function') {
        await refreshNotifications({}, { bypassCooldown: true });
      }
    } catch (err) {
      setPageError(err.response?.data?.detail || err.message || 'Failed to refresh notifications.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkAsRead = async (notifId, e) => {
    if (e) e.stopPropagation();
    if (actionLoadingId) return;
    setActionLoadingId(notifId);
    setPageError(null);
    try {
      await markAsRead(notifId);
    } catch (err) {
      setPageError(err.response?.data?.detail || err.message || 'Failed to mark notification as read.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (actionLoadingId) return;
    setActionLoadingId('all');
    setPageError(null);
    try {
      await markAllAsRead();
      setSuccessNotice('All notifications marked as read.');
      setTimeout(() => setSuccessNotice(null), 3000);
    } catch (err) {
      setPageError(err.response?.data?.detail || err.message || 'Failed to mark all notifications as read.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDelete = async (notifId, e) => {
    if (e) e.stopPropagation();
    if (actionLoadingId) return;
    setActionLoadingId(notifId);
    setPageError(null);
    try {
      await deleteNotification(notifId);
      setSuccessNotice('Notification deleted.');
      setTimeout(() => setSuccessNotice(null), 3000);
    } catch (err) {
      setPageError(err.response?.data?.detail || err.message || 'Failed to delete notification.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const filteredNotifications = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    return true;
  });

  const getIcon = (type) => {
    switch (type) {
      case 'claim':
      case 'claim_reserved':
        return <UtensilsCrossed className="w-4 h-4 text-[#533afd]" />;
      case 'food_available':
        return <Clock className="w-4 h-4 text-emerald-600" />;
      case 'success':
      case 'pickup_verified':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
      case 'donation_cancelled':
      case 'claim_released':
      case 'donation_expired':
        return <AlertTriangle className="w-4 h-4 text-amber-600" />;
      default:
        return <Info className="w-4 h-4 text-[#64748d]" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-10 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#e3e8ee] gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light text-[#0d253d] tracking-tight">
            Notifications & System Alerts
          </h1>
          <p className="text-xs sm:text-sm text-[#64748d] mt-1 font-light">
            Stay updated on real-time food claims, pickup schedules, and compliance reminders.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefresh}
            disabled={actionLoadingId === 'refresh'}
            title="Refresh notifications"
            aria-label="Refresh notifications"
          >
            <RotateCw className={`w-3.5 h-3.5 ${actionLoadingId === 'refresh' ? 'animate-spin text-[#533afd]' : 'text-[#64748d]'}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          {unreadCount > 0 && (
            <Button
              variant="subtle"
              size="sm"
              onClick={handleMarkAllAsRead}
              disabled={Boolean(actionLoadingId)}
              data-testid="mark-all-read-btn"
            >
              {actionLoadingId === 'all' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  <span>Marking...</span>
                </>
              ) : (
                <span>Mark All as Read ({unreadCount})</span>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {activeError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{activeError}</span>
          </div>
          <button
            onClick={handleRefresh}
            className="font-medium underline hover:text-rose-950 shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Success Notice */}
      {successNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-[#f6f9fc] border border-[#e3e8ee] rounded-full max-w-fit">
        <button
          onClick={() => setFilter('all')}
          data-testid="filter-all-btn"
          className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
            filter === 'all'
              ? 'bg-white text-[#533afd] shadow-xs'
              : 'text-[#64748d] hover:text-[#0d253d]'
          }`}
        >
          All Alerts ({notifications.length})
        </button>
        <button
          onClick={() => setFilter('unread')}
          data-testid="filter-unread-btn"
          className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-all cursor-pointer ${
            filter === 'unread'
              ? 'bg-white text-[#533afd] shadow-xs'
              : 'text-[#64748d] hover:text-[#0d253d]'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {/* Notification List Container */}
      <div className="bg-white border border-[#e3e8ee] rounded-xl shadow-stripe-1 divide-y divide-[#e3e8ee] overflow-hidden">
        {loading && notifications.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#533afd] mx-auto" />
            <h3 className="text-base font-normal text-[#0d253d]">
              Loading notifications...
            </h3>
            <p className="text-xs text-[#64748d] max-w-sm mx-auto font-light">
              Checking for new alerts and updates.
            </p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#f6f9fc] border border-[#e3e8ee] text-[#64748d] flex items-center justify-center mx-auto">
              {filter === 'unread' ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              ) : (
                <Bell className="w-6 h-6" />
              )}
            </div>
            <h3 className="text-base font-normal text-[#0d253d]">
              {filter === 'unread' ? 'No unread alerts' : 'No notifications to display'}
            </h3>
            <p className="text-xs text-[#64748d] max-w-sm mx-auto font-light">
              {filter === 'unread'
                ? 'You have marked all your notifications as read.'
                : 'You are completely caught up! New donation and pickup notifications will appear here.'}
            </p>
            {filter === 'unread' && notifications.length > 0 && (
              <div className="pt-2">
                <Button
                  variant="subtle"
                  size="sm"
                  onClick={() => setFilter('all')}
                >
                  View All Alerts
                </Button>
              </div>
            )}
          </div>
        ) : (
          filteredNotifications.map((notif) => {
            const hasSafeLink = isSafeInternalLink(notif.link);
            const isItemLoading = actionLoadingId === notif.id;

            return (
              <div
                key={notif.id}
                data-testid="notification-card"
                className={`p-5 flex items-start gap-4 transition-colors ${
                  notif.read ? 'bg-white' : 'bg-[#eef0ff]/30'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-white border border-[#e3e8ee] shadow-xs flex items-center justify-center shrink-0 mt-0.5">
                  {getIcon(notif.type)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h4 className="text-sm font-medium text-[#0d253d] flex items-center gap-2">
                      <span data-testid="notification-title">{notif.title}</span>
                      {!notif.read && (
                        <span className="w-2 h-2 rounded-full bg-[#533afd] inline-block" title="Unread" />
                      )}
                    </h4>
                    <span className="text-[11px] text-[#64748d] shrink-0 tnum font-light">
                      {notif.timestamp}
                    </span>
                  </div>

                  <p className="text-xs text-[#273951] leading-relaxed font-light mb-2">
                    {notif.message}
                  </p>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      {hasSafeLink && (
                        <Link
                          to={notif.link}
                          onClick={() => {
                            if (!notif.read) {
                              handleMarkAsRead(notif.id);
                            }
                          }}
                          className="text-xs text-[#533afd] font-medium hover:underline inline-flex items-center gap-1"
                        >
                          <span>View details</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      )}
                      {!notif.read && (
                        <button
                          onClick={(e) => handleMarkAsRead(notif.id, e)}
                          disabled={Boolean(actionLoadingId)}
                          data-testid="mark-read-btn"
                          className="text-[11px] text-[#64748d] hover:text-[#0d253d] cursor-pointer disabled:opacity-50"
                        >
                          {isItemLoading ? 'Updating...' : 'Mark as read'}
                        </button>
                      )}
                    </div>

                    <button
                      onClick={(e) => handleDelete(notif.id, e)}
                      disabled={Boolean(actionLoadingId)}
                      data-testid="delete-notif-btn"
                      className="text-[#64748d] hover:text-rose-600 transition-colors p-1.5 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                      title="Delete notification"
                      aria-label="Delete notification"
                    >
                      {isItemLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
